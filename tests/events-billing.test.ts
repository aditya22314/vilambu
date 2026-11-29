import { beforeEach, describe, expect, it } from "vitest";
import { claimShift, runReconfirmRound } from "@/server/services/claims";
import { cancelEvent, createEvent, updateEvent } from "@/server/services/events";
import {
  buildUpiLink,
  extendTrial,
  manualUpiProvider,
  planState,
  recordPayment,
  runDailyExpiry,
} from "@/server/services/billing";
import { CODE_ALPHABET, generateShortCode, isValidShortCode } from "@/server/services/shortcode";
import { addDays, addHours } from "@/lib/time";
import { resetDb, testDb } from "./helpers/db";
import { makeCtx } from "./helpers/ctx";
import {
  createCatererWithOwner,
  createTestEvent,
  createWorker,
  eventData,
} from "./helpers/fixtures";

const T0 = new Date("2026-12-01T04:30:00.000Z");

beforeEach(async () => {
  await resetDb();
});

describe("short codes", () => {
  it("are 6 chars without ambiguous characters", () => {
    for (const ch of "01OILUV") expect(CODE_ALPHABET).not.toContain(ch);
    for (let i = 0; i < 500; i++) {
      const c = generateShortCode();
      expect(c).toHaveLength(6);
      expect(isValidShortCode(c)).toBe(true);
    }
  });
});

describe("events", () => {
  it("create → OPEN, roles, unique code, emits event/created", async () => {
    const { ctx, events } = makeCtx(T0);
    const { owner, caterer } = await createCatererWithOwner(ctx);
    const e = await createTestEvent(ctx, owner.id, caterer.id, {
      roles: [
        { name: "Server", headcount: 20, payPerHead: 600 },
        { name: "Counter", headcount: 4, payPerHead: 700 },
      ],
    });
    expect(e.status).toBe("OPEN");
    expect(e.roles.map((r) => r.name)).toEqual(["Server", "Counter"]);
    expect(isValidShortCode(e.code)).toBe(true);
    expect(events).toEqual([{ name: "event/created", data: { eventId: e.id, version: 1 } }]);
  });

  it("validates input (end before report, window >= lead, priority both-or-none)", async () => {
    const { ctx } = makeCtx(T0);
    const { owner, caterer } = await createCatererWithOwner(ctx);
    const base = eventData(T0);
    const bad = [
      { ...base, endAt: addHours(base.reportAt, -1) },
      { ...base, reconfirmWindowHours: 12 },
      { ...base, priorityMinScore: 0.9, priorityWindowMins: null },
      { ...base, roles: [] },
      { ...base, reportAt: addHours(T0, -1), endAt: addHours(T0, 2) },
    ];
    for (const data of bad) {
      await expect(
        createEvent(ctx, { actorId: owner.id, catererId: caterer.id, data }),
      ).rejects.toMatchObject({
        code: "VALIDATION",
      });
    }
  });

  it("accepts IST datetime-local strings", async () => {
    const { ctx } = makeCtx(T0);
    const { owner, caterer } = await createCatererWithOwner(ctx);
    const e = await createEvent(ctx, {
      actorId: owner.id,
      catererId: caterer.id,
      data: { ...eventData(T0), reportAt: "2026-12-05T18:30", endAt: "2026-12-05T23:00" },
    });
    expect(e.reportAt.toISOString()).toBe("2026-12-05T13:00:00.000Z");
  });

  it("timing edit bumps version, emits event/updated, re-asks reconfirmation later", async () => {
    const { ctx, clock, events } = makeCtx(T0);
    const { owner, caterer } = await createCatererWithOwner(ctx);
    const e = await createTestEvent(ctx, owner.id, caterer.id, { reportAt: addHours(T0, 20) });
    const w = await createWorker(testDb());
    const c = await claimShift(ctx, { userId: w.id, roleId: e.roles[0].id });
    clock.set(addHours(T0, 8)); // reconfirmAt
    await runReconfirmRound(ctx, { eventId: e.id });
    expect(
      (await testDb().claim.findUniqueOrThrow({ where: { id: c.claimId } })).reconfirmDeadline,
    ).not.toBeNull();

    const data = eventData(T0, {
      reportAt: addHours(T0, 44),
      roles: [{ id: e.roles[0].id, name: "Server", headcount: 2, payPerHead: 600 }],
    });
    const u = await updateEvent(ctx, { actorId: owner.id, eventId: e.id, data });
    expect(u.scheduleVersion).toBe(2);
    expect(events).toContainEqual({ name: "event/updated", data: { eventId: e.id, version: 2 } });
    expect(
      (await testDb().claim.findUniqueOrThrow({ where: { id: c.claimId } })).reconfirmDeadline,
    ).toBeNull();
    expect(u.reconfirmSentAt).toBeNull();
  });

  it("non-timing edit keeps version; headcount increase promotes; decrease below active rejected", async () => {
    const { ctx, events } = makeCtx(T0);
    const { owner, caterer } = await createCatererWithOwner(ctx);
    const e = await createTestEvent(ctx, owner.id, caterer.id, {
      roles: [{ name: "Server", headcount: 1, payPerHead: 600 }],
    });
    const a = await createWorker(testDb());
    const b = await createWorker(testDb());
    await claimShift(ctx, { userId: a.id, roleId: e.roles[0].id });
    const cb = await claimShift(ctx, { userId: b.id, roleId: e.roles[0].id });
    expect(cb.status).toBe("WAITLISTED");

    const roleId = e.roles[0].id;
    const grow = eventData(T0, {
      title: "Renamed",
      roles: [{ id: roleId, name: "Server", headcount: 2, payPerHead: 650 }],
    });
    const u = await updateEvent(ctx, { actorId: owner.id, eventId: e.id, data: grow });
    expect(u.scheduleVersion).toBe(1);
    expect(u.title).toBe("Renamed");
    expect((await testDb().claim.findUniqueOrThrow({ where: { id: cb.claimId } })).status).toBe(
      "CONFIRMED",
    );
    expect(events.some((ev) => ev.name === "event/updated")).toBe(false);

    const shrink = eventData(T0, {
      roles: [{ id: roleId, name: "Server", headcount: 1, payPerHead: 650 }],
    });
    await expect(
      updateEvent(ctx, { actorId: owner.id, eventId: e.id, data: shrink }),
    ).rejects.toMatchObject({
      code: "HEADCOUNT_BELOW_CONFIRMED",
    });
    const dropRole = eventData(T0, {
      roles: [{ name: "Cleaning", headcount: 3, payPerHead: 500 }],
    });
    await expect(
      updateEvent(ctx, { actorId: owner.id, eventId: e.id, data: dropRole }),
    ).rejects.toMatchObject({
      code: "ROLE_HAS_CLAIMS",
    });
  });

  it("cancel → all held claims CANCELLED (no late drop), workers notified, event/cancelled emitted", async () => {
    const { ctx, clock, notices, events } = makeCtx(T0);
    const { owner, caterer } = await createCatererWithOwner(ctx);
    const e = await createTestEvent(ctx, owner.id, caterer.id, {
      roles: [{ name: "Server", headcount: 1, payPerHead: 600 }],
    });
    const a = await createWorker(testDb());
    const b = await createWorker(testDb());
    await claimShift(ctx, { userId: a.id, roleId: e.roles[0].id });
    await claimShift(ctx, { userId: b.id, roleId: e.roles[0].id });
    clock.set(addHours(e.reportAt, -2));
    const r = await cancelEvent(ctx, { actorId: owner.id, eventId: e.id });
    expect(r.cancelled).toBe(2);
    const claims = await testDb().claim.findMany({ where: { eventId: e.id } });
    expect(claims.every((c) => c.status === "CANCELLED" && !c.lateDrop)).toBe(true);
    expect(notices.filter((n) => n.kind === "eventCancelled")).toHaveLength(2);
    expect(events).toContainEqual({ name: "event/cancelled", data: { eventId: e.id } });
    await expect(
      claimShift(ctx, { userId: (await createWorker(testDb())).id, roleId: e.roles[0].id }),
    ).rejects.toMatchObject({
      code: "EVENT_NOT_OPEN",
    });
  });
});

describe("7.7 billing", () => {
  it("new caterer: TRIAL for 14 days", async () => {
    const { ctx } = makeCtx(T0);
    const { caterer } = await createCatererWithOwner(ctx);
    expect(caterer.planStatus).toBe("TRIAL");
    expect(caterer.trialEndsAt).toEqual(addDays(T0, 14));
    expect(planState(caterer, T0)).toMatchObject({
      status: "TRIAL",
      canCreateEvents: true,
      daysLeft: 14,
    });
  });

  it("after trial ends: can't create events, existing events keep working", async () => {
    const { ctx, clock } = makeCtx(T0);
    const { owner, caterer } = await createCatererWithOwner(ctx);
    const existing = await createTestEvent(ctx, owner.id, caterer.id, {
      reportAt: addDays(T0, 20),
    });
    clock.set(addDays(T0, 14));
    expect(planState(caterer, clock.now()).status).toBe("EXPIRED");
    await expect(createTestEvent(ctx, owner.id, caterer.id)).rejects.toMatchObject({
      code: "PLAN_EXPIRED",
    });
    const w = await createWorker(testDb());
    expect((await claimShift(ctx, { userId: w.id, roleId: existing.roles[0].id })).status).toBe(
      "CONFIRMED",
    );
  });

  it("daily cron flips TRIAL/ACTIVE to EXPIRED; payment re-activates until periodEnd", async () => {
    const { ctx, clock } = makeCtx(T0);
    const { owner, caterer } = await createCatererWithOwner(ctx);
    clock.set(addDays(T0, 15));
    expect((await runDailyExpiry(ctx)).expired).toBe(1);
    expect(
      (await testDb().caterer.findUniqueOrThrow({ where: { id: caterer.id } })).planStatus,
    ).toBe("EXPIRED");

    const admin = await testDb().user.create({ data: { phone: "+919000000001" } });
    const periodEnd = addDays(clock.now(), 30);
    const { caterer: paid, payment } = await recordPayment(ctx, {
      actorId: admin.id,
      catererId: caterer.id,
      amount: 499,
      reference: "UPI123",
      periodEnd,
    });
    expect(payment.amount).toBe(499);
    expect(payment.method).toBe("UPI_MANUAL");
    expect(paid.planStatus).toBe("ACTIVE");
    expect(paid.paidUntil).toEqual(periodEnd);
    await createTestEvent(ctx, owner.id, caterer.id); // allowed again
    expect((await runDailyExpiry(ctx)).expired).toBe(0);
    clock.set(addDays(periodEnd, 1));
    expect((await runDailyExpiry(ctx)).expired).toBe(1);
  });

  it("extendTrial pushes trialEndsAt", async () => {
    const { ctx, clock } = makeCtx(T0);
    const { caterer } = await createCatererWithOwner(ctx);
    clock.set(addDays(T0, 20));
    const c = await extendTrial(ctx, { catererId: caterer.id, days: 7 });
    expect(c.trialEndsAt).toEqual(addDays(clock.now(), 7));
    expect(planState(c, clock.now()).status).toBe("TRIAL");
  });

  it("UPI deep link format", () => {
    expect(buildUpiLink({ upiId: "vilambu@upi", amount: 499, catererId: "c123" })).toBe(
      "upi://pay?pa=vilambu%40upi&pn=Vilambu&am=499&cu=INR&tn=Vilambu%20c123",
    );
    const intent = manualUpiProvider.createIntent({ catererId: "c1", amount: 999 });
    expect(intent.qrPayload).toBe(intent.upiUrl);
    expect(intent.upiUrl).toContain("am=999");
  });
});
