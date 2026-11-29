import type { Ctx } from "../context";
import { completeEvent } from "../services/checkin";
import {
  handlePromotionDeadline,
  promoteWaitlist,
  releaseExpired,
  runReconfirmRound,
} from "../services/claims";
import { lifecycleSchedule } from "../services/events";
import { runDailyExpiry } from "../services/billing";
import { purgeRateLimits } from "../services/rate-limit";
import { reconfirmAtOf } from "../services/shared";

/**
 * Inngest handlers, written against a minimal `StepLike` so they can be unit-tested with a fake
 * step + mocked clock. Step results are JSON-serialised by Inngest, so they return ISO strings.
 * Every step is idempotent (services re-check state; notices are deduped).
 */
export interface StepLike {
  run<T>(id: string, fn: () => Promise<T>): Promise<T>;
  sleepUntil(id: string, time: Date | string): Promise<unknown>;
}

export async function eventLifecycleHandler(
  args: { event: { data: { eventId: string; version: number } }; step: StepLike },
  ctx: Ctx,
) {
  const { eventId, version } = args.event.data;
  const { step } = args;

  const plan = await step.run("load-schedule", async () => {
    const e = await ctx.db.event.findUnique({ where: { id: eventId } });
    if (!e || e.scheduleVersion !== version) return null;
    if (e.status !== "OPEN" && e.status !== "CLOSED") return null;
    const s = lifecycleSchedule(e);
    return { reconfirmAt: s.reconfirmAt.toISOString(), completeAt: s.completeAt.toISOString() };
  });
  if (!plan) return { skipped: "stale-or-closed" as const };

  await step.sleepUntil("wait-for-reconfirm", plan.reconfirmAt);
  const round = await step.run("send-reconfirm", async () => {
    const r = await runReconfirmRound(ctx, { eventId, version });
    return r ? { deadline: r.deadline.toISOString(), asked: r.asked } : null;
  });

  if (round) {
    await step.sleepUntil("wait-for-deadline", round.deadline);
    await step.run("release-unconfirmed", async () => {
      const e = await ctx.db.event.findUnique({
        where: { id: eventId },
        select: { scheduleVersion: true },
      });
      if (!e || e.scheduleVersion !== version) return { released: 0, promoted: 0 };
      const r = await releaseExpired(ctx, { eventId });
      return { released: r.released.length, promoted: r.promoted.length };
    });
  }

  await step.sleepUntil("wait-for-completion", plan.completeAt);
  return step.run("complete-event", () => completeEvent(ctx, { eventId, version }));
}

export async function promotionDeadlineHandler(
  args: { event: { data: { claimId: string; deadline: string } }; step: StepLike },
  ctx: Ctx,
) {
  await args.step.sleepUntil("wait-for-promotion-deadline", args.event.data.deadline);
  return args.step.run("release-if-unconfirmed", async () => {
    const r = await handlePromotionDeadline(ctx, { claimId: args.event.data.claimId });
    return { released: r.released.length, promoted: r.promoted.length };
  });
}

export async function promoteWaitlistHandler(
  args: { event: { data: { roleId: string } }; step: StepLike },
  ctx: Ctx,
) {
  return args.step.run("promote", async () => {
    const p = await promoteWaitlist(ctx, args.event.data.roleId);
    return { promoted: p.length };
  });
}

export async function dailyBillingExpiryHandler(args: { step: StepLike }, ctx: Ctx) {
  const r = await args.step.run("expire-plans", () => runDailyExpiry(ctx));
  await args.step.run("purge-rate-limits", async () => ({
    purged: await purgeRateLimits(ctx.db, ctx.now()),
  }));
  return r;
}

/**
 * Safety net (every 15 min): catches up on anything a lost Inngest event would have missed.
 * All operations are idempotent, so overlapping with the lifecycle run is harmless.
 */
export async function lifecycleSweepHandler(args: { step: StepLike }, ctx: Ctx) {
  return args.step.run("sweep", async () => {
    const now = ctx.now();
    const live = await ctx.db.event.findMany({
      where: {
        status: { in: ["OPEN", "CLOSED"] },
        endAt: { gt: new Date(now.getTime() - 7 * 86_400_000) },
      },
    });
    let asked = 0;
    let released = 0;
    let completed = 0;
    for (const e of live) {
      if (!e.reconfirmSentAt && reconfirmAtOf(e) <= now && e.reportAt > now) {
        asked += (await runReconfirmRound(ctx, { eventId: e.id }))?.asked ?? 0;
      }
      released += (await releaseExpired(ctx, { eventId: e.id })).released.length;
      if ((await completeEvent(ctx, { eventId: e.id })).completed) completed++;
    }
    return { events: live.length, asked, released, completed };
  });
}
