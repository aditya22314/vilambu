import { beforeEach, describe, expect, it } from "vitest";
import { claimShift } from "@/server/services/claims";
import {
  checkIn,
  completeEvent,
  markAttendance,
  reviewFlaggedCheckIn,
} from "@/server/services/checkin";
import { computeScore, recomputeWorkerScore } from "@/server/services/scoring";
import { haversineMeters } from "@/lib/geo";
import { addHours, addMinutes } from "@/lib/time";
import { resetDb, testDb } from "./helpers/db";
import { makeCtx } from "./helpers/ctx";
import { VENUE, createCatererWithOwner, createTestEvent, createWorker } from "./helpers/fixtures";

const T0 = new Date("2026-12-01T04:30:00.000Z");
const REPORT = addHours(T0, 48);
const END = addHours(REPORT, 5);

beforeEach(async () => {
  await resetDb();
});

/** Point `meters` north of the venue. */
const north = (meters: number) => ({ lat: VENUE.lat + meters / 111_195, lng: VENUE.lng });

async function setup(n = 3) {
  const t = makeCtx(T0);
  const { owner, caterer } = await createCatererWithOwner(t.ctx);
  const event = await createTestEvent(t.ctx, owner.id, caterer.id, {
    reportAt: REPORT,
    roles: [{ name: "Server", headcount: 10, payPerHead: 600 }],
  });
  const workers = [];
  const claims = [];
  for (let i = 0; i < n; i++) {
    const w = await createWorker(testDb());
    workers.push(w);
    claims.push(await claimShift(t.ctx, { userId: w.id, roleId: event.roles[0].id }));
  }
  return { ...t, owner, caterer, event, workers, claims };
}

const claim = (id: string) => testDb().claim.findUniqueOrThrow({ where: { id } });

describe("haversine", () => {
  it("is accurate to a few metres", () => {
    expect(Math.round(haversineMeters(VENUE, north(300)))).toBe(300);
    // Kannur → Thalassery ≈ 19.5 km
    const d = haversineMeters({ lat: 11.8745, lng: 75.3704 }, { lat: 11.7491, lng: 75.489 });
    expect(d).toBeGreaterThan(18_000);
    expect(d).toBeLessThan(20_000);
  });
});

describe("7.5 check-in", () => {
  it("within 300 m → CHECKED_IN, not flagged", async () => {
    const { ctx, clock, workers, claims } = await setup(1);
    clock.set(addMinutes(REPORT, -30));
    const r = await checkIn(ctx, {
      userId: workers[0].id,
      claimId: claims[0].claimId,
      ...north(250),
    });
    expect(r).toEqual({ status: "CHECKED_IN", flagged: false, distanceM: 250 });
  });

  it("outside 300 m or no GPS → CHECKED_IN but flagged", async () => {
    const { ctx, clock, workers, claims } = await setup(2);
    clock.set(addMinutes(REPORT, -10));
    const far = await checkIn(ctx, {
      userId: workers[0].id,
      claimId: claims[0].claimId,
      ...north(301),
    });
    expect(far.flagged).toBe(true);
    expect(far.distanceM).toBe(301);
    const noGps = await checkIn(ctx, {
      userId: workers[1].id,
      claimId: claims[1].claimId,
      lat: null,
      lng: null,
    });
    expect(noGps).toEqual({ status: "CHECKED_IN", flagged: true, distanceM: null });
  });

  it("a flagged, unreviewed check-in can be retried with GPS (keeps arrival time)", async () => {
    const { ctx, clock, owner, workers, claims } = await setup(2);
    clock.set(addMinutes(REPORT, -20));
    // tapped on the bus, 2 km away
    const first = await checkIn(ctx, {
      userId: workers[0].id,
      claimId: claims[0].claimId,
      ...north(2000),
    });
    expect(first).toMatchObject({ flagged: true, distanceM: 2000 });
    const arrivedAt = (await claim(claims[0].claimId)).checkedInAt;
    clock.set(addMinutes(REPORT, -5));
    // still outside: distance updates, stays flagged
    expect(
      await checkIn(ctx, { userId: workers[0].id, claimId: claims[0].claimId, ...north(800) }),
    ).toEqual({ status: "CHECKED_IN", flagged: true, distanceM: 800 });
    // no GPS on a retry changes nothing
    expect(
      await checkIn(ctx, {
        userId: workers[0].id,
        claimId: claims[0].claimId,
        lat: null,
        lng: null,
      }),
    ).toEqual({ status: "CHECKED_IN", flagged: true, distanceM: 800 });
    // at the venue: flag clears, original arrival time kept
    expect(
      await checkIn(ctx, { userId: workers[0].id, claimId: claims[0].claimId, ...north(100) }),
    ).toEqual({ status: "CHECKED_IN", flagged: false, distanceM: 100 });
    expect((await claim(claims[0].claimId)).checkedInAt).toEqual(arrivedAt);

    // once the supervisor has reviewed it, a retry doesn't change anything
    await checkIn(ctx, { userId: workers[1].id, claimId: claims[1].claimId });
    await reviewFlaggedCheckIn(ctx, {
      actorId: owner.id,
      claimId: claims[1].claimId,
      approve: true,
    });
    await testDb().claim.update({
      where: { id: claims[1].claimId },
      data: { checkInFlagged: true }, // simulate an approved-then-reflagged edge: reviewed wins
    });
    expect(
      await checkIn(ctx, { userId: workers[1].id, claimId: claims[1].claimId, ...north(50) }),
    ).toMatchObject({ flagged: true, distanceM: null });
  });

  it("only from reportAt − 60 min until endAt", async () => {
    const { ctx, clock, workers, claims } = await setup(1);
    clock.set(addMinutes(REPORT, -61));
    await expect(
      checkIn(ctx, { userId: workers[0].id, claimId: claims[0].claimId, ...north(0) }),
    ).rejects.toMatchObject({
      code: "CHECKIN_TOO_EARLY",
    });
    clock.set(addMinutes(END, 1));
    await expect(
      checkIn(ctx, { userId: workers[0].id, claimId: claims[0].claimId, ...north(0) }),
    ).rejects.toMatchObject({
      code: "CHECKIN_CLOSED",
    });
  });

  it("supervisor approves or rejects flagged check-ins; can mark manually", async () => {
    const { ctx, clock, owner, workers, claims } = await setup(3);
    clock.set(addMinutes(REPORT, -5));
    await checkIn(ctx, { userId: workers[0].id, claimId: claims[0].claimId });
    await checkIn(ctx, { userId: workers[1].id, claimId: claims[1].claimId });
    expect(
      (
        await reviewFlaggedCheckIn(ctx, {
          actorId: owner.id,
          claimId: claims[0].claimId,
          approve: true,
        })
      ).status,
    ).toBe("CHECKED_IN");
    expect((await claim(claims[0].claimId)).checkInFlagged).toBe(false);
    expect(
      (
        await reviewFlaggedCheckIn(ctx, {
          actorId: owner.id,
          claimId: claims[1].claimId,
          approve: false,
        })
      ).status,
    ).toBe("NO_SHOW");
    expect(
      (await markAttendance(ctx, { actorId: owner.id, claimId: claims[2].claimId, attended: true }))
        .status,
    ).toBe("CHECKED_IN");
    expect((await claim(claims[2].claimId)).markedManually).toBe(true);
  });

  it("workers can't check in to someone else's claim", async () => {
    const { ctx, clock, workers, claims } = await setup(2);
    clock.set(REPORT);
    await expect(
      checkIn(ctx, { userId: workers[1].id, claimId: claims[0].claimId }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

describe("7.6 score formula", () => {
  it("attended / (attended + noShow + 0.5 × lateDrop), null below 3 counted shifts", () => {
    expect(computeScore({ attended: 2, noShow: 0, lateDrop: 0 })).toBeNull();
    expect(computeScore({ attended: 1, noShow: 1, lateDrop: 0 })).toBeNull();
    expect(computeScore({ attended: 3, noShow: 0, lateDrop: 0 })).toBe(1);
    expect(computeScore({ attended: 2, noShow: 1, lateDrop: 0 })).toBeCloseTo(0.667, 3);
    expect(computeScore({ attended: 2, noShow: 0, lateDrop: 2 })).toBeCloseTo(2 / 3, 3);
    expect(computeScore({ attended: 8, noShow: 1, lateDrop: 2 })).toBeCloseTo(0.8, 3);
    expect(computeScore({ attended: 0, noShow: 0, lateDrop: 3 })).toBe(0);
  });
});

describe("7.6 completion + scoring", () => {
  it("at endAt + 2h: unchecked → NO_SHOW, event COMPLETED, counters + scores recomputed", async () => {
    const { ctx, clock, event, workers, claims } = await setup(3);
    clock.set(REPORT);
    await checkIn(ctx, { userId: workers[0].id, claimId: claims[0].claimId, ...north(10) });
    clock.set(addHours(END, 1));
    expect((await completeEvent(ctx, { eventId: event.id })).completed).toBe(false); // too early
    clock.set(addHours(END, 2));
    const r = await completeEvent(ctx, { eventId: event.id, version: event.scheduleVersion });
    expect(r).toEqual({ completed: true, noShows: 2 });
    expect((await testDb().event.findUniqueOrThrow({ where: { id: event.id } })).status).toBe(
      "COMPLETED",
    );
    expect((await claim(claims[1].claimId)).status).toBe("NO_SHOW");
    const p0 = await testDb().workerProfile.findUniqueOrThrow({ where: { userId: workers[0].id } });
    expect(p0.attendedCount).toBe(1);
    expect(p0.score).toBeNull(); // only 1 counted shift → "New"
    const p1 = await testDb().workerProfile.findUniqueOrThrow({ where: { userId: workers[1].id } });
    expect(p1.noShowCount).toBe(1);
    // idempotent
    expect((await completeEvent(ctx, { eventId: event.id })).completed).toBe(false);
  });

  it("score appears once 3 shifts are counted", async () => {
    const t = makeCtx(T0);
    const w = await createWorker(testDb());
    const { owner, caterer } = await createCatererWithOwner(t.ctx);
    for (let i = 0; i < 3; i++) {
      t.clock.set(addHours(T0, i * 100));
      const ev = await createTestEvent(t.ctx, owner.id, caterer.id);
      const c = await claimShift(t.ctx, { userId: w.id, roleId: ev.roles[0].id });
      t.clock.set(ev.reportAt);
      if (i < 2) await checkIn(t.ctx, { userId: w.id, claimId: c.claimId, ...north(5) });
      t.clock.set(addHours(ev.endAt, 2));
      await completeEvent(t.ctx, { eventId: ev.id });
    }
    const p = await testDb().workerProfile.findUniqueOrThrow({ where: { userId: w.id } });
    expect([p.attendedCount, p.noShowCount, p.lateDropCount]).toEqual([2, 1, 0]);
    expect(p.score).toBeCloseTo(0.667, 3);
  });

  it("supervisor can correct a no-show within 48 h of endAt (score recomputes); not after", async () => {
    const { ctx, clock, owner, event, workers, claims } = await setup(1);
    clock.set(addHours(END, 2));
    await completeEvent(ctx, { eventId: event.id });
    expect((await recomputeWorkerScore(testDb(), workers[0].id)).noShow).toBe(1);

    clock.set(addHours(END, 47));
    await markAttendance(ctx, { actorId: owner.id, claimId: claims[0].claimId, attended: true });
    const p = await testDb().workerProfile.findUniqueOrThrow({ where: { userId: workers[0].id } });
    expect(p.attendedCount).toBe(1);
    expect(p.noShowCount).toBe(0);

    clock.set(addHours(END, 49));
    await expect(
      markAttendance(ctx, { actorId: owner.id, claimId: claims[0].claimId, attended: false }),
    ).rejects.toMatchObject({ code: "CORRECTION_WINDOW_CLOSED" });
  });
});
