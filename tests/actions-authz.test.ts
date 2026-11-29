/**
 * Attack tests at the real entry points (server actions + route handlers), with the session
 * cookie, Origin and request headers under test control. See docs/SECURITY_AUDIT.md.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const jar = new Map<string, string>();
let reqHeaders = new Headers();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string, opts?: { maxAge?: number }) => {
      if (opts?.maxAge === 0) jar.delete(name);
      else jar.set(name, value);
    },
    delete: (name: string) => jar.delete(name),
  }),
  headers: async () => reqHeaders,
}));
vi.mock("next/cache", () => ({ refresh: () => {}, revalidatePath: () => {} }));

import { signSessionToken } from "@/server/auth/token";
import { SESSION_COOKIE } from "@/server/auth/session";
import { extendTrialAction, recordPaymentAction } from "@/server/actions/admin";
import {
  addMemberAction,
  cancelEventAction,
  createEventAction,
  removeMemberAction,
  resolveMapsLinkAction,
  setEventClaimsOpenAction,
  updateCatererAction,
  updateEventAction,
} from "@/server/actions/caterer";
import {
  addWorkerAction,
  markAttendanceAction,
  removeFromRosterAction,
  reviewCheckInAction,
} from "@/server/actions/roster";
import {
  cancelClaimAction,
  checkInAction,
  claimShiftAction,
  deleteAccountAction,
  reconfirmAction,
} from "@/server/actions/worker";
import { logoutAction } from "@/server/actions/auth";
import { POST as sessionPOST } from "@/app/api/auth/session/route";
import { POST as pushPOST } from "@/app/api/push/subscribe/route";
import { GET as exportGET } from "@/app/api/c/events/[id]/export/route";
import { GET as rosterGET } from "@/app/api/c/events/[id]/roster/route";
import { claimShift } from "@/server/services/claims";
import { RATE_RULES } from "@/server/services/rate-limit";
import { appCtx } from "@/server/app-context";
import { resetDb, testDb } from "./helpers/db";
import {
  createCatererWithOwner,
  createTestEvent,
  createUser,
  createWorker,
  eventData,
} from "./helpers/fixtures";

const ORIGIN = "http://vilambu.local";

async function loginAs(userId: string | null) {
  jar.clear();
  if (!userId) return;
  const u = await testDb().user.findUniqueOrThrow({ where: { id: userId } });
  jar.set(SESSION_COOKIE, await signSessionToken(userId, new Date(), u.sessionVersion));
}

function req(path: string, init: { method?: string; body?: unknown; origin?: string | null } = {}) {
  const h = new Headers({ host: "vilambu.local", "content-type": "application/json" });
  if (init.origin !== null) h.set("origin", init.origin ?? ORIGIN);
  h.set("x-real-ip", "203.0.113.7");
  return new NextRequest(`${ORIGIN}${path}`, {
    method: init.method ?? "GET",
    headers: h,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
}
const params = (id: string) => ({ params: Promise.resolve({ id }) });

async function world() {
  const ctx = appCtx();
  const a = await createCatererWithOwner(ctx);
  const b = await createCatererWithOwner(ctx);
  const eventA = await createTestEvent(ctx, a.owner.id, a.caterer.id);
  const supervisor = await createUser(testDb(), { name: "Captain" });
  await testDb().member.create({
    data: { catererId: a.caterer.id, userId: supervisor.id, role: "SUPERVISOR" },
  });
  const ownerMember = await testDb().member.findFirstOrThrow({
    where: { catererId: a.caterer.id, userId: a.owner.id },
  });
  const worker = await createWorker(testDb(), { name: "Worker" });
  const other = await createWorker(testDb(), { name: "Other" });
  const claim = await claimShift(ctx, { userId: worker.id, roleId: eventA.roles[0].id });
  return { a, b, eventA, supervisor, ownerMember, worker, other, claim };
}

beforeEach(async () => {
  await resetDb();
  jar.clear();
  reqHeaders = new Headers();
});
afterEach(() => vi.unstubAllEnvs());

const FORBIDDEN = { ok: false, error: "FORBIDDEN" };

describe("authorization at the action layer", () => {
  it("non-admins can't record payments or extend trials (admin = ADMIN_PHONES)", async () => {
    const w = await world();
    for (const who of [w.a.owner.id, w.supervisor.id, w.worker.id]) {
      await loginAs(who);
      expect(
        await recordPaymentAction({
          catererId: w.a.caterer.id,
          amount: 499,
          periodEnd: new Date(Date.now() + 30 * 86_400_000),
        }),
      ).toMatchObject(FORBIDDEN);
      expect(await extendTrialAction({ catererId: w.a.caterer.id, days: 365 })).toMatchObject(
        FORBIDDEN,
      );
    }
    const caterer = await testDb().caterer.findUniqueOrThrow({ where: { id: w.a.caterer.id } });
    expect(caterer.paidUntil).toBeNull();
  });

  it("the admin phone can", async () => {
    const w = await world();
    const admin = await createUser(testDb(), { phone: "+919000000001" });
    await loginAs(admin.id);
    expect(await extendTrialAction({ catererId: w.a.caterer.id, days: 7 })).toMatchObject({
      ok: true,
    });
  });

  it("a supervisor can't do owner-only things", async () => {
    const w = await world();
    await loginAs(w.supervisor.id);
    const data = eventData(new Date());
    expect(await createEventAction({ catererId: w.a.caterer.id, data })).toMatchObject(FORBIDDEN);
    expect(await updateEventAction({ eventId: w.eventA.id, data })).toMatchObject(FORBIDDEN);
    expect(await cancelEventAction({ eventId: w.eventA.id })).toMatchObject(FORBIDDEN);
    expect(await addMemberAction({ catererId: w.a.caterer.id, phone: "9876500001" })).toMatchObject(
      FORBIDDEN,
    );
    expect(
      await removeMemberAction({ catererId: w.a.caterer.id, memberId: w.ownerMember.id }),
    ).toMatchObject(FORBIDDEN);
    expect(
      await updateCatererAction({ catererId: w.a.caterer.id, upiNote: "pay me instead" }),
    ).toMatchObject(FORBIDDEN);
    // …but can run the roster (Spec §2)
    expect(await setEventClaimsOpenAction({ eventId: w.eventA.id, open: false })).toMatchObject({
      ok: true,
    });
  });

  it("caterer B can't touch caterer A's event, roster, members or export", async () => {
    const w = await world();
    await loginAs(w.b.owner.id);
    expect(
      await addWorkerAction({
        eventId: w.eventA.id,
        roleId: w.eventA.roles[0].id,
        phone: "9876500002",
      }),
    ).toMatchObject(FORBIDDEN);
    expect(await removeFromRosterAction({ claimId: w.claim.claimId })).toMatchObject(FORBIDDEN);
    expect(await markAttendanceAction({ claimId: w.claim.claimId, attended: false })).toMatchObject(
      FORBIDDEN,
    );
    expect(await reviewCheckInAction({ claimId: w.claim.claimId, approve: false })).toMatchObject(
      FORBIDDEN,
    );
    expect(await setEventClaimsOpenAction({ eventId: w.eventA.id, open: false })).toMatchObject(
      FORBIDDEN,
    );
    expect(
      await removeMemberAction({ catererId: w.a.caterer.id, memberId: w.ownerMember.id }),
    ).toMatchObject(FORBIDDEN);
    // Using my own caterer id with A's member id doesn't work either.
    expect(
      await removeMemberAction({ catererId: w.b.caterer.id, memberId: w.ownerMember.id }),
    ).toMatchObject({ ok: false, error: "NOT_FOUND" });
    // B's role id smuggled into A's event (and vice versa) is refused.
    const eventB = await createTestEvent(appCtx(), w.b.owner.id, w.b.caterer.id);
    expect(
      await addWorkerAction({
        eventId: eventB.id,
        roleId: w.eventA.roles[0].id,
        phone: "9876500003",
      }),
    ).toMatchObject({ ok: false, error: "NOT_FOUND" });
    const res = await exportGET(req(`/api/c/events/${w.eventA.id}/export`), params(w.eventA.id));
    expect(res.status).toBe(403);
    expect(await res.text()).not.toContain(w.worker.phone);
    const roster = await rosterGET(req(`/api/c/events/${w.eventA.id}/roster`), params(w.eventA.id));
    expect(roster.status).toBe(403);
  });

  it("a worker can't act on someone else's claim, run rosters or use the Maps resolver", async () => {
    const w = await world();
    await loginAs(w.other.id);
    const id = w.claim.claimId;
    expect(await cancelClaimAction({ claimId: id })).toMatchObject({ error: "NOT_FOUND" });
    expect(await reconfirmAction({ claimId: id, coming: false })).toMatchObject({
      error: "NOT_FOUND",
    });
    expect(await checkInAction({ claimId: id, lat: 11.87, lng: 75.37 })).toMatchObject({
      error: "NOT_FOUND",
    });
    expect(await markAttendanceAction({ claimId: id, attended: true })).toMatchObject(FORBIDDEN);
    expect(await resolveMapsLinkAction({ url: "https://maps.app.goo.gl/abc" })).toMatchObject(
      FORBIDDEN,
    );
    const res = await exportGET(req(`/api/c/events/${w.eventA.id}/export`), params(w.eventA.id));
    expect(res.status).toBe(403);
    const c = await testDb().claim.findUniqueOrThrow({ where: { id } });
    expect(c.status).toBe("CONFIRMED");
  });

  it("logged out → UNAUTHENTICATED everywhere", async () => {
    const w = await world();
    await loginAs(null);
    expect(await claimShiftAction({ roleId: w.eventA.roles[0].id })).toMatchObject({
      error: "UNAUTHENTICATED",
    });
    const res = await exportGET(req(`/api/c/events/${w.eventA.id}/export`), params(w.eventA.id));
    expect(res.status).toBe(401);
  });

  it("forged or tampered cookies are rejected", async () => {
    const w = await world();
    const good = await signSessionToken(w.a.owner.id);
    jar.set(SESSION_COOKIE, good.slice(0, -2) + (good.endsWith("A") ? "BB" : "AA"));
    expect(await cancelEventAction({ eventId: w.eventA.id })).toMatchObject({
      error: "UNAUTHENTICATED",
    });
    // alg=none token
    const [, payload] = good.split(".");
    jar.set(SESSION_COOKIE, `${btoa('{"alg":"none"}').replace(/=/g, "")}.${payload}.`);
    expect(await cancelEventAction({ eventId: w.eventA.id })).toMatchObject({
      error: "UNAUTHENTICATED",
    });
  });
});

describe("sessions", () => {
  it("S-05 logout revokes the token everywhere (a copied cookie stops working)", async () => {
    const w = await world();
    await loginAs(w.a.owner.id);
    const stolen = jar.get(SESSION_COOKIE)!;
    expect(await setEventClaimsOpenAction({ eventId: w.eventA.id, open: false })).toMatchObject({
      ok: true,
    });
    await logoutAction();
    expect(jar.has(SESSION_COOKIE)).toBe(false);
    jar.set(SESSION_COOKIE, stolen);
    expect(await setEventClaimsOpenAction({ eventId: w.eventA.id, open: true })).toMatchObject({
      error: "UNAUTHENTICATED",
    });
  });

  it("account deletion kills the session", async () => {
    const w = await world();
    await loginAs(w.worker.id);
    const token = jar.get(SESSION_COOKIE)!;
    expect(await deleteAccountAction()).toMatchObject({ ok: true });
    jar.set(SESSION_COOKIE, token);
    expect(await claimShiftAction({ roleId: w.eventA.roles[0].id })).toMatchObject({
      error: "UNAUTHENTICATED",
    });
  });

  it("dev OTP bypass is refused by a production server even with AUTH_DEV_BYPASS=true", async () => {
    vi.stubEnv("AUTH_DEV_BYPASS", "true");
    vi.stubEnv("NODE_ENV", "production");
    const res = await sessionPOST(
      req("/api/auth/session", { method: "POST", body: { phone: "9876543210", otp: "000000" } }),
    );
    expect(res.status).toBe(400);
    expect(jar.has(SESSION_COOKIE)).toBe(false);
    expect(await testDb().user.count({ where: { phone: "+919876543210" } })).toBe(0);
  });

  it("dev bypass works in development (control) and the cookie is httpOnly + lax", async () => {
    vi.stubEnv("AUTH_DEV_BYPASS", "true");
    vi.stubEnv("NODE_ENV", "development");
    const res = await sessionPOST(
      req("/api/auth/session", { method: "POST", body: { phone: "9876543210", otp: "000000" } }),
    );
    expect(res.status).toBe(200);
    expect(jar.has(SESSION_COOKIE)).toBe(true);
    const { sessionCookieOptions } = await import("@/server/auth/session");
    expect(sessionCookieOptions).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });
  });

  it("CSRF: cross-site and Origin-less POSTs to route handlers are refused", async () => {
    vi.stubEnv("AUTH_DEV_BYPASS", "true");
    vi.stubEnv("NODE_ENV", "development");
    for (const origin of ["https://evil.example", "null", null]) {
      const res = await sessionPOST(
        req("/api/auth/session", {
          method: "POST",
          origin,
          body: { phone: "9876543210", otp: "000000" },
        }),
      );
      expect(res.status).toBe(403);
    }
    const w = await world();
    await loginAs(w.worker.id);
    const res = await pushPOST(
      req("/api/push/subscribe", {
        method: "POST",
        origin: "https://evil.example",
        body: {
          endpoint: "https://fcm.googleapis.com/fcm/send/x",
          keys: { p256dh: "k", auth: "a" },
        },
      }),
    );
    expect(res.status).toBe(403);
  });
});

describe("abuse", () => {
  it("S-01 login attempts are rate-limited per IP", async () => {
    vi.stubEnv("AUTH_DEV_BYPASS", "true");
    vi.stubEnv("NODE_ENV", "development");
    let last = 0;
    for (let i = 0; i <= RATE_RULES.sessionIp.limit; i++) {
      const res = await sessionPOST(
        req("/api/auth/session", { method: "POST", body: { phone: "9876543210", otp: "111111" } }),
      );
      last = res.status;
      if (i < RATE_RULES.sessionIp.limit) expect(res.status).toBe(401);
      else expect(res.headers.get("retry-after")).toMatch(/^\d+$/);
    }
    expect(last).toBe(429);
  });

  it("S-01 claim spam across many events is throttled per user", async () => {
    const w = await world();
    const ctx = appCtx();
    const events = await Promise.all(
      Array.from({ length: RATE_RULES.claim.limit + 1 }, () =>
        createTestEvent(ctx, w.b.owner.id, w.b.caterer.id),
      ),
    );
    await loginAs(w.other.id);
    const results = [];
    for (const e of events) results.push(await claimShiftAction({ roleId: e.roles[0].id }));
    expect(results.slice(0, -1).every((r) => r.ok)).toBe(true);
    expect(results.at(-1)).toMatchObject({ ok: false, error: "RATE_LIMITED" });
    expect(await testDb().claim.count({ where: { userId: w.other.id } })).toBe(
      RATE_RULES.claim.limit,
    );
  });

  it("S-02 push subscribe refuses non-push-service endpoints (SSRF)", async () => {
    const w = await world();
    await loginAs(w.worker.id);
    const res = await pushPOST(
      req("/api/push/subscribe", {
        method: "POST",
        body: {
          endpoint: "http://169.254.169.254/latest/meta-data",
          keys: { p256dh: "k", auth: "a" },
        },
      }),
    );
    expect(res.status).toBe(400);
    expect(await testDb().pushSubscription.count()).toBe(0);
  });

  it("S-09 a worker never sees other workers' phone numbers on the shift page", async () => {
    const w = await world();
    const { getShiftPage } = await import("@/server/queries/shift");
    const page = await getShiftPage(testDb(), w.eventA.code, w.other.id);
    expect(JSON.stringify(page)).not.toContain(w.worker.phone);
    expect(JSON.stringify(page)).not.toContain(w.a.owner.phone);
  });
});
