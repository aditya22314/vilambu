import { beforeEach, describe, expect, it } from "vitest";
import {
  cancelClaim,
  claimShift,
  handlePromotionDeadline,
  promoteWaitlist,
  releaseExpired,
  respondReconfirm,
  runReconfirmRound,
} from "@/server/services/claims";
import { addHours, addMinutes } from "@/lib/time";
import { resetDb, testDb } from "./helpers/db";
import { makeCtx } from "./helpers/ctx";
import { createCatererWithOwner, createTestEvent, createWorker } from "./helpers/fixtures";

const T0 = new Date("2026-12-01T04:30:00.000Z");
const REPORT = addHours(T0, 48);
const RECONFIRM_AT = addHours(REPORT, -12);
const DEADLINE = addHours(RECONFIRM_AT, 3);

beforeEach(async () => {
  await resetDb();
});

/** Event with one role (headcount 2), 2 confirmed + 2 waitlisted. */
async function filledEvent() {
  const t = makeCtx(T0);
  const { owner, caterer } = await createCatererWithOwner(t.ctx);
  const event = await createTestEvent(t.ctx, owner.id, caterer.id, { reportAt: REPORT });
  const role = event.roles[0];
  const workers = [];
  const claims = [];
  for (let i = 0; i < 4; i++) {
    const w = await createWorker(testDb(), { name: `W${i}` });
    workers.push(w);
    claims.push(await claimShift(t.ctx, { userId: w.id, roleId: role.id }));
    t.clock.advance(1000);
  }
  return { ...t, owner, caterer, event, role, workers, claims };
}

const claim = (id: string) => testDb().claim.findUniqueOrThrow({ where: { id } });
const profile = (userId: string) => testDb().workerProfile.findUniqueOrThrow({ where: { userId } });

describe("7.2 cancelling", () => {
  it("early cancel: no late drop, oldest waitlisted promoted with plain CONFIRMED + 'You're in!'", async () => {
    const { ctx, notices, events, workers, claims } = await filledEvent();
    const r = await cancelClaim(ctx, { userId: workers[0].id, claimId: claims[0].claimId });
    expect(r.lateDrop).toBe(false);
    expect((await claim(claims[0].claimId)).status).toBe("CANCELLED");
    const promoted = await claim(claims[2].claimId);
    expect(promoted.status).toBe("CONFIRMED");
    expect(promoted.reconfirmDeadline).toBeNull();
    expect((await claim(claims[3].claimId)).status).toBe("WAITLISTED");
    expect(notices.map((n) => [n.kind, n.userId])).toEqual([["promoted", workers[2].id]]);
    expect(events.filter((e) => e.name === "claim/promoted")).toHaveLength(0); // none before reconfirmAt
    expect((await profile(workers[0].id)).lateDropCount).toBe(0);
  });

  it("cancel within the lead window counts as a late drop", async () => {
    const { ctx, clock, workers, claims } = await filledEvent();
    clock.set(addHours(REPORT, -5));
    const r = await cancelClaim(ctx, { userId: workers[1].id, claimId: claims[1].claimId });
    expect(r.lateDrop).toBe(true);
    expect((await claim(claims[1].claimId)).lateDrop).toBe(true);
    expect((await profile(workers[1].id)).lateDropCount).toBe(1);
  });

  it("cancelling a waitlisted claim promotes nobody and is never a late drop", async () => {
    const { ctx, clock, notices, workers, claims } = await filledEvent();
    clock.set(addHours(REPORT, -2));
    const r = await cancelClaim(ctx, { userId: workers[3].id, claimId: claims[3].claimId });
    expect(r.lateDrop).toBe(false);
    expect(r.promoted).toHaveLength(0);
    expect(notices).toHaveLength(0);
  });

  it("is not allowed at/after reportAt, nor on someone else's claim", async () => {
    const { ctx, clock, workers, claims } = await filledEvent();
    await expect(
      cancelClaim(ctx, { userId: workers[1].id, claimId: claims[0].claimId }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    clock.set(REPORT);
    await expect(
      cancelClaim(ctx, { userId: workers[0].id, claimId: claims[0].claimId }),
    ).rejects.toMatchObject({
      code: "EVENT_STARTED",
    });
  });
});

describe("7.3 reconfirmation", () => {
  it("reconfirm round sets deadline = reconfirmAt + window and pushes every CONFIRMED claim once", async () => {
    const { ctx, clock, notices, event, claims, workers } = await filledEvent();
    clock.set(RECONFIRM_AT);
    const r = await runReconfirmRound(ctx, { eventId: event.id, version: event.scheduleVersion });
    expect(r?.deadline).toEqual(DEADLINE);
    expect(r?.asked).toBe(2);
    expect((await claim(claims[0].claimId)).reconfirmDeadline).toEqual(DEADLINE);
    expect((await claim(claims[2].claimId)).reconfirmDeadline).toBeNull(); // waitlisted
    expect(
      notices
        .filter((n) => n.kind === "reconfirm")
        .map((n) => n.userId)
        .sort(),
    ).toEqual([workers[0].id, workers[1].id].sort());
    // idempotent re-run (Inngest retry) keeps the same deadline and dedupe keys
    const again = await runReconfirmRound(ctx, {
      eventId: event.id,
      version: event.scheduleVersion,
    });
    expect(again?.deadline).toEqual(DEADLINE);
    expect(new Set(notices.map((n) => n.dedupeKey)).size).toBe(2);
  });

  it("stale version → no-op", async () => {
    const { ctx, clock, event } = await filledEvent();
    clock.set(RECONFIRM_AT);
    expect(
      await runReconfirmRound(ctx, { eventId: event.id, version: event.scheduleVersion + 1 }),
    ).toBeNull();
  });

  it("Yes → RECONFIRMED; No → CANCELLED with late drop and promotion", async () => {
    const { ctx, clock, event, claims, workers } = await filledEvent();
    clock.set(RECONFIRM_AT);
    await runReconfirmRound(ctx, { eventId: event.id });
    clock.advance(30 * 60_000);
    expect(
      (
        await respondReconfirm(ctx, {
          userId: workers[0].id,
          claimId: claims[0].claimId,
          coming: true,
        })
      ).status,
    ).toBe("RECONFIRMED");
    const no = await respondReconfirm(ctx, {
      userId: workers[1].id,
      claimId: claims[1].claimId,
      coming: false,
    });
    expect(no).toEqual({ status: "CANCELLED", lateDrop: true });
    expect((await profile(workers[1].id)).lateDropCount).toBe(1);
    expect((await claim(claims[2].claimId)).status).toBe("CONFIRMED");
  });

  it("Yes after the deadline is rejected", async () => {
    const { ctx, clock, event, claims, workers } = await filledEvent();
    clock.set(RECONFIRM_AT);
    await runReconfirmRound(ctx, { eventId: event.id });
    clock.set(addMinutes(DEADLINE, 1));
    await expect(
      respondReconfirm(ctx, { userId: workers[0].id, claimId: claims[0].claimId, coming: true }),
    ).rejects.toMatchObject({ code: "RECONFIRM_DEADLINE_PASSED" });
  });

  it("at the deadline: unconfirmed → RELEASED + late drop + push; waitlist promoted with confirm-by deadline", async () => {
    const { ctx, clock, notices, events, event, claims, workers } = await filledEvent();
    clock.set(RECONFIRM_AT);
    await runReconfirmRound(ctx, { eventId: event.id });
    await respondReconfirm(ctx, {
      userId: workers[0].id,
      claimId: claims[0].claimId,
      coming: true,
    });
    clock.set(DEADLINE);
    const r = await releaseExpired(ctx, { eventId: event.id });
    expect(r.released).toEqual([claims[1].claimId]);
    const rel = await claim(claims[1].claimId);
    expect(rel.status).toBe("RELEASED");
    expect(rel.lateDrop).toBe(true);
    expect((await profile(workers[1].id)).lateDropCount).toBe(1);
    expect((await claim(claims[0].claimId)).status).toBe("RECONFIRMED");

    // 7.4: promoted after reconfirmAt → CONFIRMED with deadline = min(now + 60m, reportAt − 60m)
    const p = await claim(claims[2].claimId);
    expect(p.status).toBe("CONFIRMED");
    expect(p.reconfirmDeadline).toEqual(addMinutes(DEADLINE, 60));
    expect(notices.some((n) => n.kind === "released" && n.userId === workers[1].id)).toBe(true);
    const promo = notices.find((n) => n.kind === "promotedConfirm");
    expect(promo?.userId).toBe(workers[2].id);
    expect(promo?.vars.deadline).toEqual(addMinutes(DEADLINE, 60));
    expect(events).toContainEqual({
      name: "claim/promoted",
      data: {
        claimId: claims[2].claimId,
        eventId: event.id,
        deadline: addMinutes(DEADLINE, 60).toISOString(),
      },
    });

    // idempotent
    expect((await releaseExpired(ctx, { eventId: event.id })).released).toHaveLength(0);
  });

  it("promotion deadline: if the promoted person doesn't confirm, release them and promote the next", async () => {
    const { ctx, clock, event, claims, workers } = await filledEvent();
    clock.set(RECONFIRM_AT);
    await runReconfirmRound(ctx, { eventId: event.id });
    await respondReconfirm(ctx, {
      userId: workers[0].id,
      claimId: claims[0].claimId,
      coming: true,
    });
    clock.set(DEADLINE);
    await releaseExpired(ctx, { eventId: event.id }); // W1 released, W2 promoted
    clock.set(addMinutes(DEADLINE, 61));
    const r = await handlePromotionDeadline(ctx, { claimId: claims[2].claimId });
    expect(r.released).toEqual([claims[2].claimId]);
    expect((await claim(claims[2].claimId)).status).toBe("RELEASED");
    const next = await claim(claims[3].claimId);
    expect(next.status).toBe("CONFIRMED");
    expect(next.reconfirmDeadline).toEqual(addMinutes(DEADLINE, 121));
  });

  it("promoted person who confirms in time is kept", async () => {
    const { ctx, clock, event, claims, workers } = await filledEvent();
    clock.set(RECONFIRM_AT);
    await runReconfirmRound(ctx, { eventId: event.id });
    clock.set(DEADLINE);
    await releaseExpired(ctx, { eventId: event.id });
    clock.advance(10 * 60_000);
    await respondReconfirm(ctx, {
      userId: workers[2].id,
      claimId: claims[2].claimId,
      coming: true,
    });
    clock.advance(60 * 60_000);
    const r = await handlePromotionDeadline(ctx, { claimId: claims[2].claimId });
    expect(r.released).toHaveLength(0);
    expect((await claim(claims[2].claimId)).status).toBe("RECONFIRMED");
  });

  it("promotion deadline is capped at reportAt − 60 min", async () => {
    const { ctx, clock, workers, claims } = await filledEvent();
    clock.set(addMinutes(REPORT, -90)); // after reconfirmAt, 90 min before report
    await cancelClaim(ctx, { userId: workers[0].id, claimId: claims[0].claimId });
    const p = await claim(claims[2].claimId);
    expect(p.status).toBe("CONFIRMED");
    expect(p.reconfirmDeadline).toEqual(addMinutes(REPORT, -60));
  });

  it("no promotions once now > reportAt − 60 min", async () => {
    const { ctx, clock, workers, claims, role } = await filledEvent();
    clock.set(addMinutes(REPORT, -59));
    const r = await cancelClaim(ctx, { userId: workers[0].id, claimId: claims[0].claimId });
    expect(r.promoted).toHaveLength(0);
    expect((await claim(claims[2].claimId)).status).toBe("WAITLISTED");
    expect(await promoteWaitlist(ctx, role.id)).toHaveLength(0);
  });
});
