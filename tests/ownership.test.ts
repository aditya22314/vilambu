import { beforeEach, describe, expect, it } from "vitest";
import { addMember, removeMember, updateCaterer } from "@/server/services/caterers";
import { claimShift, cancelClaim, respondReconfirm } from "@/server/services/claims";
import { markAttendance, reviewFlaggedCheckIn } from "@/server/services/checkin";
import {
  cancelEvent,
  createEvent,
  setEventClaimsOpen,
  updateEvent,
} from "@/server/services/events";
import { exportEventCsv } from "@/server/services/export";
import { addWorkerByPhone, removeFromRoster } from "@/server/services/roster";
import { getCatererSettings, getEventRoster } from "@/server/queries/caterer";
import { getClaimDetail } from "@/server/queries/me";
import { addHours } from "@/lib/time";
import { resetDb, testDb } from "./helpers/db";
import { makeCtx } from "./helpers/ctx";
import {
  createCatererWithOwner,
  createTestEvent,
  createUser,
  createWorker,
  eventData,
} from "./helpers/fixtures";

const T0 = new Date("2026-12-01T04:30:00.000Z");

beforeEach(async () => {
  await resetDb();
});

async function twoCaterers() {
  const t = makeCtx(T0);
  const a = await createCatererWithOwner(t.ctx);
  const b = await createCatererWithOwner(t.ctx);
  const eventA = await createTestEvent(t.ctx, a.owner.id, a.caterer.id);
  const worker = await createWorker(testDb());
  const claim = await claimShift(t.ctx, { userId: worker.id, roleId: eventA.roles[0].id });
  const supervisor = await createUser(testDb(), { name: "Captain" });
  await testDb().member.create({
    data: { catererId: a.caterer.id, userId: supervisor.id, role: "SUPERVISOR" },
  });
  return { ...t, a, b, eventA, worker, claim, supervisor };
}

const FORBIDDEN = { code: "FORBIDDEN" };

describe("ownership: another caterer's owner", () => {
  it("cannot edit, cancel, pause, view, export or manage the roster of my event", async () => {
    const { ctx, b, eventA, claim } = await twoCaterers();
    const actorId = b.owner.id;
    const eventId = eventA.id;
    await expect(updateEvent(ctx, { actorId, eventId, data: eventData(T0) })).rejects.toMatchObject(
      FORBIDDEN,
    );
    await expect(cancelEvent(ctx, { actorId, eventId })).rejects.toMatchObject(FORBIDDEN);
    await expect(setEventClaimsOpen(ctx, { actorId, eventId, open: false })).rejects.toMatchObject(
      FORBIDDEN,
    );
    await expect(getEventRoster(testDb(), actorId, eventId, "en")).rejects.toMatchObject(FORBIDDEN);
    await expect(exportEventCsv(ctx, { actorId, eventId })).rejects.toMatchObject(FORBIDDEN);
    await expect(
      addWorkerByPhone(ctx, { actorId, eventId, roleId: eventA.roles[0].id, phone: "9876543210" }),
    ).rejects.toMatchObject(FORBIDDEN);
    await expect(removeFromRoster(ctx, { actorId, claimId: claim.claimId })).rejects.toMatchObject(
      FORBIDDEN,
    );
    await expect(
      markAttendance(ctx, { actorId, claimId: claim.claimId, attended: true }),
    ).rejects.toMatchObject(FORBIDDEN);
    await expect(
      reviewFlaggedCheckIn(ctx, { actorId, claimId: claim.claimId, approve: true }),
    ).rejects.toMatchObject(FORBIDDEN);
  });

  it("cannot create events or members for my caterer", async () => {
    const { ctx, a, b } = await twoCaterers();
    await expect(
      createEvent(ctx, { actorId: b.owner.id, catererId: a.caterer.id, data: eventData(T0) }),
    ).rejects.toMatchObject(FORBIDDEN);
    await expect(
      addMember(ctx, { actorId: b.owner.id, catererId: a.caterer.id, phone: "9876543210" }),
    ).rejects.toMatchObject(FORBIDDEN);
    await expect(
      getCatererSettings(testDb(), b.owner.id, a.caterer.id, "en"),
    ).rejects.toMatchObject(FORBIDDEN);
  });
});

describe("ownership: supervisor", () => {
  it("can manage the roster and export, but not events, members, profile or billing", async () => {
    const { ctx, clock, a, eventA, supervisor, claim } = await twoCaterers();
    const actorId = supervisor.id;
    await expect(getEventRoster(testDb(), actorId, eventA.id, "ml")).resolves.toBeTruthy();
    await expect(exportEventCsv(ctx, { actorId, eventId: eventA.id })).resolves.toBeTruthy();
    const added = await addWorkerByPhone(ctx, {
      actorId,
      eventId: eventA.id,
      roleId: eventA.roles[0].id,
      phone: "98765 43210",
      name: "Walk-in",
    });
    expect(added.status).toBe("CONFIRMED");
    clock.set(eventA.reportAt);
    await expect(
      markAttendance(ctx, { actorId, claimId: claim.claimId, attended: true }),
    ).resolves.toMatchObject({
      status: "CHECKED_IN",
    });

    await expect(
      createEvent(ctx, { actorId, catererId: a.caterer.id, data: eventData(clock.now()) }),
    ).rejects.toMatchObject(FORBIDDEN);
    await expect(cancelEvent(ctx, { actorId, eventId: eventA.id })).rejects.toMatchObject(
      FORBIDDEN,
    );
    await expect(
      addMember(ctx, { actorId, catererId: a.caterer.id, phone: "9876500000" }),
    ).rejects.toMatchObject(FORBIDDEN);
    await expect(
      updateCaterer(ctx, { actorId, catererId: a.caterer.id, name: "X" }),
    ).rejects.toMatchObject(FORBIDDEN);
    const settings = await getCatererSettings(testDb(), actorId, a.caterer.id, "en");
    expect(settings.billing).toBeNull();
  });

  it("owner manages members; can't remove the last owner", async () => {
    const { ctx, a } = await twoCaterers();
    const m = await addMember(ctx, {
      actorId: a.owner.id,
      catererId: a.caterer.id,
      phone: "+91 98765 11111",
    });
    expect(m.role).toBe("SUPERVISOR");
    await expect(
      addMember(ctx, { actorId: a.owner.id, catererId: a.caterer.id, phone: "9876511111" }),
    ).rejects.toMatchObject({ code: "ALREADY_MEMBER" });
    const ownerMember = await testDb().member.findFirstOrThrow({
      where: { catererId: a.caterer.id, role: "OWNER" },
    });
    await expect(
      removeMember(ctx, { actorId: a.owner.id, catererId: a.caterer.id, memberId: ownerMember.id }),
    ).rejects.toMatchObject({ code: "LAST_OWNER" });
    await removeMember(ctx, { actorId: a.owner.id, catererId: a.caterer.id, memberId: m.id });
  });
});

describe("ownership: workers", () => {
  it("can only act on and see their own claims", async () => {
    const { ctx, claim, eventA } = await twoCaterers();
    const other = await createWorker(testDb());
    await expect(
      cancelClaim(ctx, { userId: other.id, claimId: claim.claimId }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      respondReconfirm(ctx, { userId: other.id, claimId: claim.claimId, coming: true }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await getClaimDetail(testDb(), other.id, claim.claimId, T0)).toBeNull();
    // a plain worker is not a caterer member
    await expect(getEventRoster(testDb(), other.id, eventA.id, "en")).rejects.toMatchObject(
      FORBIDDEN,
    );
    await expect(
      markAttendance(ctx, { actorId: other.id, claimId: claim.claimId, attended: false }),
    ).rejects.toMatchObject(FORBIDDEN);
  });

  it("manual add: ROLE_FULL unless overCapacity; re-adds a cancelled claim", async () => {
    const { ctx, a } = await twoCaterers();
    const e = await createTestEvent(ctx, a.owner.id, a.caterer.id, {
      reportAt: addHours(T0, 30),
      roles: [{ name: "Server", headcount: 1, payPerHead: 500 }],
    });
    const w = await createWorker(testDb());
    const c = await claimShift(ctx, { userId: w.id, roleId: e.roles[0].id });
    await expect(
      addWorkerByPhone(ctx, {
        actorId: a.owner.id,
        eventId: e.id,
        roleId: e.roles[0].id,
        phone: "9876522222",
      }),
    ).rejects.toMatchObject({ code: "ROLE_FULL" });
    const forced = await addWorkerByPhone(ctx, {
      actorId: a.owner.id,
      eventId: e.id,
      roleId: e.roles[0].id,
      phone: "9876522222",
      overCapacity: true,
    });
    expect(forced.status).toBe("CONFIRMED");
    await cancelClaim(ctx, { userId: w.id, claimId: c.claimId });
    const phone = (await testDb().user.findUniqueOrThrow({ where: { id: w.id } })).phone;
    const again = await addWorkerByPhone(ctx, {
      actorId: a.owner.id,
      eventId: e.id,
      roleId: e.roles[0].id,
      phone,
      overCapacity: true,
    });
    expect(again.claimId).toBe(c.claimId);
  });
});
