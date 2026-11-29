import { beforeEach, describe, expect, it } from "vitest";
import { cancelClaim, claimShift, respondReconfirm } from "@/server/services/claims";
import { checkIn } from "@/server/services/checkin";
import { updateEvent } from "@/server/services/events";
import {
  eventLifecycleHandler,
  lifecycleSweepHandler,
  promotionDeadlineHandler,
  type StepLike,
} from "@/server/inngest/handlers";
import { addHours, addMinutes } from "@/lib/time";
import { resetDb, testDb } from "./helpers/db";
import { makeCtx } from "./helpers/ctx";
import {
  VENUE,
  createCatererWithOwner,
  createTestEvent,
  createWorker,
  eventData,
} from "./helpers/fixtures";

const T0 = new Date("2026-12-01T04:30:00.000Z");
const REPORT = addHours(T0, 48);

beforeEach(async () => {
  await resetDb();
});

/**
 * Fake Inngest step: sleepUntil advances the mocked clock; `onSleep` hooks run before the clock
 * moves, i.e. "while the function is asleep" (e.g. workers tapping Yes).
 */
function fakeStep(
  clock: { now: () => Date; set: (d: Date) => void },
  onSleep: Record<string, () => Promise<void>> = {},
) {
  const log: string[] = [];
  const step: StepLike = {
    async run(id, fn) {
      log.push(`run:${id}`);
      // emulate JSON round-trip of step results
      return JSON.parse(JSON.stringify((await fn()) ?? null));
    },
    async sleepUntil(id, time) {
      log.push(`sleep:${id}`);
      await onSleep[id]?.();
      const t = new Date(time);
      if (t > clock.now()) clock.set(t);
    },
  };
  return { step, log };
}

describe("Inngest event lifecycle (mocked time)", () => {
  it("reconfirm → release + promote → complete + no-shows + scores", async () => {
    const t = makeCtx(T0);
    const { owner, caterer } = await createCatererWithOwner(t.ctx);
    const event = await createTestEvent(t.ctx, owner.id, caterer.id, { reportAt: REPORT });
    const ws: { id: string }[] = [];
    const cs: { claimId: string }[] = [];
    for (let i = 0; i < 3; i++) {
      const w = await createWorker(testDb());
      ws.push(w);
      cs.push(await claimShift(t.ctx, { userId: w.id, roleId: event.roles[0].id }));
      t.clock.advance(1000);
    }
    // W0, W1 confirmed; W2 waitlisted.
    const { step, log } = fakeStep(t.clock, {
      // after the reconfirm push, W0 taps Yes; W1 never answers
      "wait-for-deadline": async () => {
        await respondReconfirm(t.ctx, { userId: ws[0].id, claimId: cs[0].claimId, coming: true });
      },
      // during the event W0 checks in; W2 (promoted) never shows up
      "wait-for-completion": async () => {
        t.clock.set(REPORT);
        await checkIn(t.ctx, {
          userId: ws[0].id,
          claimId: cs[0].claimId,
          lat: VENUE.lat,
          lng: VENUE.lng,
        });
      },
    });

    const result = await eventLifecycleHandler(
      { event: { data: { eventId: event.id, version: event.scheduleVersion } }, step },
      t.ctx,
    );
    expect(log).toEqual([
      "run:load-schedule",
      "sleep:wait-for-reconfirm",
      "run:send-reconfirm",
      "sleep:wait-for-deadline",
      "run:release-unconfirmed",
      "sleep:wait-for-completion",
      "run:complete-event",
    ]);
    expect(result).toEqual({ completed: true, noShows: 1 });
    const final = await testDb().claim.findMany({
      where: { eventId: event.id },
      orderBy: { createdAt: "asc" },
    });
    // W0 checked in; W1 released (didn't confirm); W2 promoted with deadline then no-show at completion
    expect(final.map((c) => c.status)).toEqual(["CHECKED_IN", "RELEASED", "NO_SHOW"]);
    expect(t.notices.map((n) => n.kind)).toEqual([
      "reconfirm",
      "reconfirm",
      "released",
      "promotedConfirm",
    ]);
    expect(t.events.filter((e) => e.name === "claim/promoted")).toHaveLength(1);
    const p1 = await testDb().workerProfile.findUniqueOrThrow({ where: { userId: ws[1].id } });
    expect(p1.lateDropCount).toBe(1);
  });

  it("stale version no-ops (event was edited → a newer run owns the schedule)", async () => {
    const t = makeCtx(T0);
    const { owner, caterer } = await createCatererWithOwner(t.ctx);
    const event = await createTestEvent(t.ctx, owner.id, caterer.id, { reportAt: REPORT });
    await updateEvent(t.ctx, {
      actorId: owner.id,
      eventId: event.id,
      data: eventData(T0, {
        reportAt: addHours(REPORT, 2),
        roles: [{ id: event.roles[0].id, name: "Server", headcount: 2, payPerHead: 600 }],
      }),
    });
    const { step, log } = fakeStep(t.clock);
    const r = await eventLifecycleHandler(
      { event: { data: { eventId: event.id, version: 1 } }, step },
      t.ctx,
    );
    expect(r).toEqual({ skipped: "stale-or-closed" });
    expect(log).toEqual(["run:load-schedule"]);
  });

  it("promotion-deadline function releases an unconfirmed promotee and promotes the next", async () => {
    const t = makeCtx(T0);
    const { owner, caterer } = await createCatererWithOwner(t.ctx);
    const event = await createTestEvent(t.ctx, owner.id, caterer.id, {
      reportAt: REPORT,
      roles: [{ name: "Server", headcount: 1, payPerHead: 600 }],
    });
    const ws: { id: string }[] = [];
    const cs: { claimId: string }[] = [];
    for (let i = 0; i < 3; i++) {
      const w = await createWorker(testDb());
      ws.push(w);
      cs.push(await claimShift(t.ctx, { userId: w.id, roleId: event.roles[0].id }));
      t.clock.advance(1000);
    }
    t.clock.set(addHours(REPORT, -6)); // after reconfirmAt
    await cancelClaim(t.ctx, { userId: ws[0].id, claimId: cs[0].claimId });
    const promoted = t.events.find((e) => e.name === "claim/promoted");
    expect(promoted).toBeTruthy();
    const { step } = fakeStep(t.clock);
    const r = await promotionDeadlineHandler(
      { event: { data: promoted!.data as { claimId: string; deadline: string } }, step },
      t.ctx,
    );
    expect(r).toEqual({ released: 1, promoted: 1 });
    expect(t.clock.now()).toEqual(addMinutes(addHours(REPORT, -6), 60));
    const statuses = (
      await testDb().claim.findMany({ where: { eventId: event.id }, orderBy: { createdAt: "asc" } })
    ).map((c) => c.status);
    expect(statuses).toEqual(["CANCELLED", "RELEASED", "CONFIRMED"]);
  });

  it("sweep catches up a missed reconfirm round / completion", async () => {
    const t = makeCtx(T0);
    const { owner, caterer } = await createCatererWithOwner(t.ctx);
    const event = await createTestEvent(t.ctx, owner.id, caterer.id, { reportAt: REPORT });
    const w = await createWorker(testDb());
    await claimShift(t.ctx, { userId: w.id, roleId: event.roles[0].id });
    t.clock.set(addHours(REPORT, -11));
    const { step } = fakeStep(t.clock);
    expect(await lifecycleSweepHandler({ step }, t.ctx)).toMatchObject({ asked: 1 });
    t.clock.set(addHours(event.endAt, 3));
    expect(await lifecycleSweepHandler({ step }, t.ctx)).toMatchObject({
      released: 1,
      completed: 1,
    });
  });
});
