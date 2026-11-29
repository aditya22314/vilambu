import { beforeEach, describe, expect, it } from "vitest";
import { claimShift, cancelClaim } from "@/server/services/claims";
import { addHours, addMinutes } from "@/lib/time";
import { resetDb, testDb } from "./helpers/db";
import { makeCtx } from "./helpers/ctx";
import {
  createCatererWithOwner,
  createTestEvent,
  createUser,
  createWorker,
} from "./helpers/fixtures";

const T0 = new Date("2026-12-01T04:30:00.000Z"); // 10:00 IST

beforeEach(async () => {
  await resetDb();
});

async function setup(overrides: Parameters<typeof createTestEvent>[3] = {}) {
  const t = makeCtx(T0);
  const { owner, caterer } = await createCatererWithOwner(t.ctx);
  const event = await createTestEvent(t.ctx, owner.id, caterer.id, overrides);
  return { ...t, owner, caterer, event, role: event.roles[0] };
}

describe("7.1 claiming", () => {
  it("confirms while there is space, then waitlists in createdAt order", async () => {
    const { ctx, clock, role } = await setup();
    const w = await Promise.all([1, 2, 3, 4].map(() => createWorker(testDb())));
    const results = [];
    for (const u of w) {
      results.push(await claimShift(ctx, { userId: u.id, roleId: role.id }));
      clock.advance(1000);
    }
    expect(results.map((r) => r.status)).toEqual([
      "CONFIRMED",
      "CONFIRMED",
      "WAITLISTED",
      "WAITLISTED",
    ]);
    expect(results[2].waitlistPosition).toBe(1);
    expect(results[3].waitlistPosition).toBe(2);
  });

  it("rejects a second claim for the same event (one role per person)", async () => {
    const t = makeCtx(T0);
    const { owner, caterer } = await createCatererWithOwner(t.ctx);
    const event = await createTestEvent(t.ctx, owner.id, caterer.id, {
      roles: [
        { name: "Server", headcount: 5, payPerHead: 600 },
        { name: "Counter", headcount: 2, payPerHead: 700 },
      ],
    });
    const w = await createWorker(testDb());
    await claimShift(t.ctx, { userId: w.id, roleId: event.roles[0].id });
    await expect(
      claimShift(t.ctx, { userId: w.id, roleId: event.roles[1].id }),
    ).rejects.toMatchObject({
      code: "ALREADY_CLAIMED",
    });
  });

  it("requires a worker profile", async () => {
    const { ctx, role } = await setup();
    const u = await createUser(testDb());
    await expect(claimShift(ctx, { userId: u.id, roleId: role.id })).rejects.toMatchObject({
      code: "NEEDS_ONBOARDING",
    });
  });

  it("rejects when the event is not OPEN or has started", async () => {
    const { ctx, clock, role, event } = await setup();
    const w = await createWorker(testDb());
    await testDb().event.update({ where: { id: event.id }, data: { status: "CLOSED" } });
    await expect(claimShift(ctx, { userId: w.id, roleId: role.id })).rejects.toMatchObject({
      code: "EVENT_NOT_OPEN",
    });
    await testDb().event.update({ where: { id: event.id }, data: { status: "OPEN" } });
    clock.set(event.reportAt);
    await expect(claimShift(ctx, { userId: w.id, roleId: role.id })).rejects.toMatchObject({
      code: "EVENT_STARTED",
    });
  });

  it("rejects before opensAt", async () => {
    const { ctx, role } = await setup({ opensAt: addHours(T0, 2) });
    const w = await createWorker(testDb());
    await expect(claimShift(ctx, { userId: w.id, roleId: role.id })).rejects.toMatchObject({
      code: "EVENT_NOT_STARTED_CLAIMS",
    });
  });

  it("claims within reconfirmLeadHours of reportAt go straight to RECONFIRMED", async () => {
    const { ctx, clock, role, event } = await setup({ reportAt: addHours(T0, 20) });
    const w = await createWorker(testDb());
    clock.set(addHours(event.reportAt, -11)); // inside 12 h lead window
    const r = await claimShift(ctx, { userId: w.id, roleId: role.id });
    expect(r.status).toBe("RECONFIRMED");
    const c = await testDb().claim.findUniqueOrThrow({ where: { id: r.claimId } });
    expect(c.reconfirmedAt).toEqual(clock.now());
  });

  it("does not count CANCELLED/RELEASED/WAITLISTED claims against headcount", async () => {
    const { ctx, role } = await setup({
      roles: [{ name: "Server", headcount: 1, payPerHead: 500 }],
    });
    const a = await createWorker(testDb());
    const b = await createWorker(testDb());
    const ra = await claimShift(ctx, { userId: a.id, roleId: role.id });
    await cancelClaim(ctx, { userId: a.id, claimId: ra.claimId });
    const rb = await claimShift(ctx, { userId: b.id, roleId: role.id });
    expect(rb.status).toBe("CONFIRMED");
  });
});

describe("7.1 priority window", () => {
  const prio = { priorityMinScore: 0.9, priorityWindowMins: 30 };

  it("only workers with score >= min and >= 3 counted shifts may claim during the window", async () => {
    const { ctx, clock, role } = await setup({
      ...prio,
      roles: [{ name: "Server", headcount: 10, payPerHead: 600 }],
    });
    const star = await createWorker(testDb(), { score: 0.95, attended: 19, noShow: 1 });
    const low = await createWorker(testDb(), { score: 0.5, attended: 2, noShow: 2 });
    const fresh = await createWorker(testDb(), { score: null });

    expect((await claimShift(ctx, { userId: star.id, roleId: role.id })).status).toBe("CONFIRMED");
    const err = await claimShift(ctx, { userId: low.id, roleId: role.id }).catch((e) => e);
    expect(err.code).toBe("PRIORITY_WINDOW");
    expect(err.meta.opensForEveryoneAt).toEqual(addMinutes(T0, 30));
    await expect(claimShift(ctx, { userId: fresh.id, roleId: role.id })).rejects.toMatchObject({
      code: "PRIORITY_WINDOW",
    });

    clock.set(addMinutes(T0, 30)); // window over
    expect((await claimShift(ctx, { userId: low.id, roleId: role.id })).status).toBe("CONFIRMED");
    expect((await claimShift(ctx, { userId: fresh.id, roleId: role.id })).status).toBe("CONFIRMED");
  });

  it("a stale high score without 3 counted shifts does not qualify", async () => {
    const { ctx, role } = await setup(prio);
    const odd = await createWorker(testDb(), { score: 1, attended: 2 });
    await expect(claimShift(ctx, { userId: odd.id, roleId: role.id })).rejects.toMatchObject({
      code: "PRIORITY_WINDOW",
    });
  });
});

describe("7.1 concurrency", () => {
  it("50 parallel claims on headcount 30 → exactly 30 confirmed, 20 waitlisted, no duplicates", async () => {
    const { ctx, role, event } = await setup({
      roles: [{ name: "Server", headcount: 30, payPerHead: 600 }],
    });
    const workers = [];
    for (let i = 0; i < 50; i++) workers.push(await createWorker(testDb(), { name: `W${i}` }));

    const results = await Promise.allSettled(
      workers.map((w) => claimShift(ctx, { userId: w.id, roleId: role.id })),
    );
    const rejected = results.filter((r) => r.status === "rejected");
    expect(rejected).toHaveLength(0);

    const claims = await testDb().claim.findMany({ where: { eventId: event.id } });
    expect(claims).toHaveLength(50);
    expect(claims.filter((c) => c.status === "CONFIRMED")).toHaveLength(30);
    expect(claims.filter((c) => c.status === "WAITLISTED")).toHaveLength(20);
    expect(new Set(claims.map((c) => c.userId)).size).toBe(50);

    // Double-tap from the same worker in parallel → still a single claim.
    const extra = await createWorker(testDb());
    const dup = await Promise.allSettled([
      claimShift(ctx, { userId: extra.id, roleId: role.id }),
      claimShift(ctx, { userId: extra.id, roleId: role.id }),
      claimShift(ctx, { userId: extra.id, roleId: role.id }),
    ]);
    expect(dup.filter((d) => d.status === "fulfilled")).toHaveLength(1);
    expect(await testDb().claim.count({ where: { userId: extra.id } })).toBe(1);
  });
});
