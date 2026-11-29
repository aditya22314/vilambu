import type { Claim, Event } from "@/generated/prisma/client";
import type { ClaimStatus } from "@/generated/prisma/enums";
import type { Ctx } from "../context";
import { AppError } from "../errors";
import type { AppEvent } from "../inngest/events";
import { RULES } from "../config";
import { addMinutes, maxDate, minDate } from "@/lib/time";
import type { Notice } from "./notify";
import { meetsPriority, recomputeWorkerScore } from "./scoring";
import {
  ACTIVE_STATUSES,
  CONFIRMED_LIKE,
  HOLDING_STATUSES,
  TX_OPTIONS,
  claimUrl,
  countActive,
  isUniqueViolation,
  lockRole,
  reconfirmAtOf,
  type Tx,
} from "./shared";

/* -------------------------------------------------------------------------- */
/*                                   Claiming                                 */
/* -------------------------------------------------------------------------- */

export interface ClaimResult {
  claimId: string;
  status: ClaimStatus;
  /** 1-based position when WAITLISTED */
  waitlistPosition: number | null;
}

/** When the priority window ends (null if none configured). */
export function priorityWindowEndsAt(
  e: Pick<Event, "opensAt" | "priorityMinScore" | "priorityWindowMins">,
) {
  if (e.priorityMinScore == null || !e.priorityWindowMins) return null;
  return addMinutes(e.opensAt, e.priorityWindowMins);
}

/**
 * Pure eligibility check (Spec 7.1), shared by the shift page (to show the right button)
 * and claimShift(). Throws AppError with a reason code.
 */
export function assertClaimable(
  event: Pick<Event, "status" | "reportAt" | "opensAt" | "priorityMinScore" | "priorityWindowMins">,
  profile: Parameters<typeof meetsPriority>[0],
  now: Date,
) {
  if (event.status !== "OPEN") throw new AppError("EVENT_NOT_OPEN");
  if (now >= event.reportAt) throw new AppError("EVENT_STARTED");
  if (now < event.opensAt)
    throw new AppError("EVENT_NOT_STARTED_CLAIMS", undefined, { opensAt: event.opensAt });
  if (!profile) throw new AppError("NEEDS_ONBOARDING");
  const windowEnd = priorityWindowEndsAt(event);
  if (windowEnd && now < windowEnd && !meetsPriority(profile, event.priorityMinScore!)) {
    throw new AppError("PRIORITY_WINDOW", undefined, { opensForEveryoneAt: windowEnd });
  }
}

/**
 * Claim a spot in a role. Concurrency-safe: the role row is locked with
 * SELECT ... FOR UPDATE, so capacity checks are serialized per role.
 */
export async function claimShift(
  ctx: Ctx,
  input: { userId: string; roleId: string },
): Promise<ClaimResult> {
  const now = ctx.now();
  const role = await ctx.db.role.findUnique({
    where: { id: input.roleId },
    include: { event: true },
  });
  if (!role) throw new AppError("NOT_FOUND");
  const user = await ctx.db.user.findUnique({
    where: { id: input.userId },
    include: { worker: true },
  });
  if (!user || user.deletedAt) throw new AppError("UNAUTHENTICATED");
  assertClaimable(role.event, user.worker, now);

  const existing = await ctx.db.claim.findUnique({
    where: { eventId_userId: { eventId: role.eventId, userId: input.userId } },
  });
  if (existing) throw new AppError("ALREADY_CLAIMED", undefined, { claimId: existing.id });

  try {
    return await ctx.db.$transaction(async (tx) => {
      await lockRole(tx, role.id);
      // Re-read event inside the lock (it may have been cancelled/edited meanwhile).
      const event = await tx.event.findUniqueOrThrow({ where: { id: role.eventId } });
      const fresh = await tx.role.findUniqueOrThrow({ where: { id: role.id } });
      assertClaimable(event, user.worker, now);
      const active = await countActive(tx, role.id);
      const hasSpace = active < fresh.headcount;
      const inLeadWindow = now >= reconfirmAtOf(event);
      const status: ClaimStatus = !hasSpace
        ? "WAITLISTED"
        : inLeadWindow
          ? "RECONFIRMED"
          : "CONFIRMED";
      const claim = await tx.claim.create({
        data: {
          eventId: event.id,
          roleId: role.id,
          userId: input.userId,
          status,
          createdAt: now,
          confirmedAt: hasSpace ? now : null,
          reconfirmedAt: status === "RECONFIRMED" ? now : null,
        },
      });
      const waitlistPosition = status === "WAITLISTED" ? await waitlistPositionOf(tx, claim) : null;
      return { claimId: claim.id, status, waitlistPosition };
    }, TX_OPTIONS);
  } catch (e) {
    if (isUniqueViolation(e)) throw new AppError("ALREADY_CLAIMED");
    throw e;
  }
}

export async function waitlistPositionOf(
  db: Tx | Ctx["db"],
  claim: Pick<Claim, "id" | "roleId" | "createdAt">,
) {
  const ahead = await db.claim.count({
    where: {
      roleId: claim.roleId,
      status: "WAITLISTED",
      OR: [
        { createdAt: { lt: claim.createdAt } },
        { createdAt: claim.createdAt, id: { lt: claim.id } },
      ],
    },
  });
  return ahead + 1;
}

/* -------------------------------------------------------------------------- */
/*                               Waitlist promotion                           */
/* -------------------------------------------------------------------------- */

export interface Promotion {
  claimId: string;
  userId: string;
  eventId: string;
  /** Set when promoted after reconfirmAt: they must confirm by then. */
  deadline: Date | null;
}

/** Promotions stop once now > reportAt − 60 min (Spec 7.4). */
export function promotionCutoff(e: Pick<Event, "reportAt">) {
  return addMinutes(e.reportAt, -RULES.PROMOTION_STOP_BEFORE_REPORT_MIN);
}

/**
 * Promote oldest WAITLISTED claims into free slots of a role.
 * Caller MUST hold the role lock (lockRole) in `tx`.
 */
export async function promoteWaitlistTx(tx: Tx, roleId: string, now: Date): Promise<Promotion[]> {
  const role = await tx.role.findUniqueOrThrow({ where: { id: roleId }, include: { event: true } });
  const event = role.event;
  if (event.status !== "OPEN" && event.status !== "CLOSED") return [];
  if (now > promotionCutoff(event)) return [];
  const active = await countActive(tx, roleId);
  const free = role.headcount - active;
  if (free <= 0) return [];
  const next = await tx.claim.findMany({
    where: { roleId, status: "WAITLISTED" },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    take: free,
  });
  const afterReconfirm = now >= reconfirmAtOf(event);
  const deadline = afterReconfirm
    ? minDate(addMinutes(now, RULES.PROMOTION_CONFIRM_MIN), promotionCutoff(event))
    : null;
  const out: Promotion[] = [];
  for (const c of next) {
    const res = await tx.claim.updateMany({
      where: { id: c.id, status: "WAITLISTED" },
      data: {
        status: "CONFIRMED",
        confirmedAt: now,
        promotedAt: now,
        reconfirmDeadline: deadline,
        reconfirmedAt: null,
      },
    });
    if (res.count === 1) out.push({ claimId: c.id, userId: c.userId, eventId: event.id, deadline });
  }
  return out;
}

export function promotionNotices(
  event: Pick<Event, "title" | "reportAt">,
  promos: Promotion[],
): Notice[] {
  return promos.map((p) => ({
    userId: p.userId,
    kind: p.deadline ? "promotedConfirm" : "promoted",
    claimId: p.claimId,
    url: claimUrl(p.claimId),
    vars: { title: event.title, at: event.reportAt, deadline: p.deadline ?? undefined },
    dedupeKey: `promoted:${p.claimId}:${(p.deadline ?? event.reportAt).toISOString()}`,
  }));
}

export function promotionEvents(promos: Promotion[]): AppEvent[] {
  return promos
    .filter((p) => p.deadline)
    .map((p) => ({
      name: "claim/promoted" as const,
      data: { claimId: p.claimId, eventId: p.eventId, deadline: p.deadline!.toISOString() },
    }));
}

/** Locks the role, promotes, then notifies + emits. Safe to call repeatedly. */
export async function promoteWaitlist(ctx: Ctx, roleId: string): Promise<Promotion[]> {
  const now = ctx.now();
  const { promos, event } = await ctx.db.$transaction(async (tx) => {
    await lockRole(tx, roleId);
    const promos = await promoteWaitlistTx(tx, roleId, now);
    const role = await tx.role.findUniqueOrThrow({
      where: { id: roleId },
      include: { event: true },
    });
    return { promos, event: role.event };
  }, TX_OPTIONS);
  await afterPromotion(ctx, event, promos);
  return promos;
}

async function afterPromotion(
  ctx: Ctx,
  event: Pick<Event, "title" | "reportAt">,
  promos: Promotion[],
) {
  if (!promos.length) return;
  await ctx.notify(promotionNotices(event, promos));
  await ctx.emit(promotionEvents(promos));
}

/* -------------------------------------------------------------------------- */
/*                                  Cancelling                                */
/* -------------------------------------------------------------------------- */

export interface CancelResult {
  status: "CANCELLED";
  lateDrop: boolean;
  promoted: Promotion[];
}

/**
 * Worker cancels their claim (Spec 7.2). Allowed until reportAt.
 * Late drop if a confirmed claim is cancelled within reconfirmLeadHours of reportAt.
 * `forceLateDrop` is used by "No" on the reconfirmation prompt.
 */
export async function cancelClaim(
  ctx: Ctx,
  input: { userId: string; claimId: string; forceLateDrop?: boolean },
): Promise<CancelResult> {
  const now = ctx.now();
  const claim = await ctx.db.claim.findUnique({
    where: { id: input.claimId },
    include: { event: true },
  });
  if (!claim || claim.userId !== input.userId) throw new AppError("NOT_FOUND");
  if (now >= claim.event.reportAt) throw new AppError("EVENT_STARTED");

  const result = await ctx.db.$transaction(async (tx) => {
    await lockRole(tx, claim.roleId);
    const c = await tx.claim.findUniqueOrThrow({ where: { id: claim.id } });
    if (!HOLDING_STATUSES.includes(c.status)) throw new AppError("INVALID_STATUS");
    const wasConfirmed = CONFIRMED_LIKE.includes(c.status);
    const lateDrop =
      wasConfirmed && (Boolean(input.forceLateDrop) || now >= reconfirmAtOf(claim.event));
    await tx.claim.update({
      where: { id: c.id },
      data: { status: "CANCELLED", cancelledAt: now, lateDrop, reconfirmDeadline: null },
    });
    if (lateDrop) await recomputeWorkerScore(tx, c.userId);
    const promoted = wasConfirmed ? await promoteWaitlistTx(tx, c.roleId, now) : [];
    return { status: "CANCELLED" as const, lateDrop, promoted };
  }, TX_OPTIONS);

  await afterPromotion(ctx, claim.event, result.promoted);
  return result;
}

/* -------------------------------------------------------------------------- */
/*                                Reconfirmation                              */
/* -------------------------------------------------------------------------- */

/** Worker answers "Still coming?" (Spec 7.3). */
export async function respondReconfirm(
  ctx: Ctx,
  input: { userId: string; claimId: string; coming: boolean },
): Promise<{ status: ClaimStatus; lateDrop?: boolean }> {
  const now = ctx.now();
  const claim = await ctx.db.claim.findUnique({
    where: { id: input.claimId },
    include: { event: true },
  });
  if (!claim || claim.userId !== input.userId) throw new AppError("NOT_FOUND");
  if (now >= claim.event.reportAt) throw new AppError("EVENT_STARTED");

  if (!input.coming) {
    if (!CONFIRMED_LIKE.includes(claim.status)) throw new AppError("INVALID_STATUS");
    const r = await cancelClaim(ctx, {
      userId: input.userId,
      claimId: input.claimId,
      forceLateDrop: true,
    });
    return { status: r.status, lateDrop: r.lateDrop };
  }

  if (claim.status === "RECONFIRMED") return { status: "RECONFIRMED" };
  if (claim.status !== "CONFIRMED") throw new AppError("INVALID_STATUS");
  if (claim.reconfirmDeadline && now > claim.reconfirmDeadline) {
    throw new AppError("RECONFIRM_DEADLINE_PASSED");
  }
  // The deadline is re-checked in the UPDATE itself, so a "Yes" racing the release job can't
  // win after the deadline (and the event mustn't have started meanwhile).
  const res = await ctx.db.claim.updateMany({
    where: {
      id: claim.id,
      status: "CONFIRMED",
      OR: [{ reconfirmDeadline: null }, { reconfirmDeadline: { gte: now } }],
      event: { reportAt: { gt: now }, status: { in: ["OPEN", "CLOSED"] } },
    },
    data: { status: "RECONFIRMED", reconfirmedAt: now },
  });
  if (res.count === 0) throw new AppError("INVALID_STATUS");
  return { status: "RECONFIRMED" };
}

/**
 * Reconfirmation round at reconfirmAt (Inngest). For every CONFIRMED claim without a
 * deadline: set reconfirmDeadline and push "Still coming?". Idempotent:
 * already-asked claims keep their deadline and notices are deduped.
 * Returns the deadline to sleep until, or null if the run is stale.
 */
export async function runReconfirmRound(
  ctx: Ctx,
  input: { eventId: string; version?: number },
): Promise<{ deadline: Date; asked: number } | null> {
  const now = ctx.now();
  const event = await ctx.db.event.findUnique({ where: { id: input.eventId } });
  if (!event) return null;
  if (input.version !== undefined && event.scheduleVersion !== input.version) return null;
  if (event.status !== "OPEN" && event.status !== "CLOSED") return null;
  const reconfirmAt = reconfirmAtOf(event);
  // Deterministic across retries: anchored on the first send time.
  const sentAt = event.reconfirmSentAt ?? now;
  const deadline = maxDate(
    addMinutes(reconfirmAt, event.reconfirmWindowHours * 60),
    addMinutes(sentAt, RULES.RECONFIRM_MIN_ANSWER_MIN),
  );
  const pending = await ctx.db.claim.findMany({
    where: { eventId: event.id, status: "CONFIRMED", reconfirmDeadline: null },
    select: { id: true, userId: true },
  });
  if (pending.length) {
    await ctx.db.claim.updateMany({
      where: { id: { in: pending.map((c) => c.id) }, status: "CONFIRMED", reconfirmDeadline: null },
      data: { reconfirmDeadline: deadline },
    });
  }
  if (!event.reconfirmSentAt) {
    await ctx.db.event.update({ where: { id: event.id }, data: { reconfirmSentAt: now } });
  }
  // Notify everyone currently CONFIRMED with this round's deadline (deduped per claim+version).
  const toAsk = await ctx.db.claim.findMany({
    where: { eventId: event.id, status: "CONFIRMED", reconfirmDeadline: deadline },
    select: { id: true, userId: true },
  });
  await ctx.notify(
    toAsk.map((c) => ({
      userId: c.userId,
      kind: "reconfirm" as const,
      claimId: c.id,
      url: claimUrl(c.id),
      vars: { title: event.title, at: event.reportAt, deadline },
      dedupeKey: `reconfirm:${c.id}:v${event.scheduleVersion}`,
    })),
  );
  return { deadline, asked: toAsk.length };
}

/**
 * Release CONFIRMED claims whose reconfirmDeadline has passed (Spec 7.3/7.4):
 * RELEASED + late drop + push, then promote the waitlist per role. Idempotent.
 * Pass `claimId` to restrict to a single (promoted) claim.
 */
export async function releaseExpired(
  ctx: Ctx,
  input: { eventId: string; claimId?: string },
): Promise<{ released: string[]; promoted: Promotion[] }> {
  const now = ctx.now();
  const event = await ctx.db.event.findUnique({ where: { id: input.eventId } });
  if (!event || (event.status !== "OPEN" && event.status !== "CLOSED")) {
    return { released: [], promoted: [] };
  }
  const candidates = await ctx.db.claim.findMany({
    where: {
      eventId: event.id,
      status: "CONFIRMED",
      reconfirmDeadline: { lte: now },
      ...(input.claimId ? { id: input.claimId } : {}),
    },
    select: { roleId: true },
  });
  const roleIds = [...new Set(candidates.map((c) => c.roleId))];
  const released: { id: string; userId: string }[] = [];
  const promoted: Promotion[] = [];
  for (const roleId of roleIds) {
    await ctx.db.$transaction(async (tx) => {
      await lockRole(tx, roleId);
      const due = await tx.claim.findMany({
        where: {
          roleId,
          status: "CONFIRMED",
          reconfirmDeadline: { lte: now },
          ...(input.claimId ? { id: input.claimId } : {}),
        },
        select: { id: true, userId: true },
      });
      if (!due.length) return;
      await tx.claim.updateMany({
        where: { id: { in: due.map((d) => d.id) }, status: "CONFIRMED" },
        data: { status: "RELEASED", releasedAt: now, lateDrop: true },
      });
      for (const d of due) await recomputeWorkerScore(tx, d.userId);
      released.push(...due);
      promoted.push(...(await promoteWaitlistTx(tx, roleId, now)));
    }, TX_OPTIONS);
  }
  await ctx.notify(
    released.map((r) => ({
      userId: r.userId,
      kind: "released" as const,
      claimId: r.id,
      url: claimUrl(r.id),
      vars: { title: event.title, at: event.reportAt },
      dedupeKey: `released:${r.id}`,
    })),
  );
  await afterPromotion(ctx, event, promoted);
  return { released: released.map((r) => r.id), promoted };
}

/** Promotion-deadline job: release one promoted claim if still unconfirmed, then promote next. */
export async function handlePromotionDeadline(ctx: Ctx, input: { claimId: string }) {
  const claim = await ctx.db.claim.findUnique({ where: { id: input.claimId } });
  if (!claim || claim.status !== "CONFIRMED" || !claim.reconfirmDeadline) {
    return { released: [], promoted: [] };
  }
  return releaseExpired(ctx, { eventId: claim.eventId, claimId: claim.id });
}

export { ACTIVE_STATUSES };
