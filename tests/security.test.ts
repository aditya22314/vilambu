/**
 * Security audit regression tests (docs/SECURITY_AUDIT.md). Finding ids in test names.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { safeNextPath } from "@/lib/safe-next";
import { isTrustedMapsUrl } from "@/lib/maps";
import { parseIstLocal } from "@/lib/time";
import { buildCsp, staticSecurityHeaders } from "@/lib/security-headers";
import { eventInputSchema, isAllowedPushEndpoint, pushSubscriptionSchema } from "@/lib/validators";
import { redact } from "@/server/log";
import { signSessionToken, verifySessionToken } from "@/server/auth/token";
import { FirebaseVerifier, MAX_AUTH_AGE_S } from "@/server/auth/verifiers";
import { inngestDevMode } from "@/server/inngest/client";
import { resolveMapsLink } from "@/server/services/maps";
import {
  RATE_RULES,
  enforceRateLimit,
  hitRateLimit,
  purgeRateLimits,
} from "@/server/services/rate-limit";
import { MAX_PUSH_SUBS_PER_USER, savePushSubscription } from "@/server/services/notify";
import { deleteAccount } from "@/server/services/account";
import { claimShift } from "@/server/services/claims";
import { cancelEvent } from "@/server/services/events";
import { checkIn, completeEvent, markAttendance } from "@/server/services/checkin";
import { addWorkerByPhone } from "@/server/services/roster";
import { recomputeWorkerScore } from "@/server/services/scoring";
import { addHours } from "@/lib/time";
import { resetDb, testDb } from "./helpers/db";
import { makeCtx } from "./helpers/ctx";
import {
  VENUE,
  createCatererWithOwner,
  createTestEvent,
  createUser,
  createWorker,
  eventData,
} from "./helpers/fixtures";

const verifyIdToken = vi.fn();
vi.mock("@/server/auth/firebase-admin", () => ({
  getFirebaseAuth: () => ({ verifyIdToken }),
}));

const T0 = new Date("2026-12-01T04:30:00.000Z");

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("S-03 open redirect via ?next=", () => {
  it("keeps same-origin paths", () => {
    expect(safeNextPath("/s/ABC234")).toBe("/s/ABC234");
    expect(safeNextPath("/c/events/x?share=1#top")).toBe("/c/events/x?share=1#top");
    expect(safeNextPath(undefined)).toBe("/me");
  });
  it.each([
    "//evil.example",
    "/\\evil.example",
    "/\\/evil.example",
    "/\t/evil.example",
    "/\n/evil.example",
    "https://evil.example",
    "javascript:alert(1)",
    "evil.example",
    "/%5Cevil.example".replace("%5C", "\\"),
  ])("refuses %j", (n) => {
    expect(safeNextPath(n)).toBe("/me");
  });
  it("refuses arrays (repeated ?next=) and absurd lengths", () => {
    expect(safeNextPath(["/a", "/b"] as unknown as string)).toBe("/me");
    expect(safeNextPath("/" + "a".repeat(600))).toBe("/me");
  });
});

describe("S-02 web-push endpoint SSRF", () => {
  it.each([
    "https://fcm.googleapis.com/fcm/send/abc",
    "https://updates.push.services.mozilla.com/wpush/v2/abc",
    "https://wns2-par02p.notify.windows.com/w/?token=abc",
    "https://web.push.apple.com/QGx",
  ])("accepts real push services: %s", (e) => expect(isAllowedPushEndpoint(e)).toBe(true));
  it.each([
    "http://169.254.169.254/latest/meta-data/",
    "https://127.0.0.1/x",
    "https://localhost:3000/api/auth/logout",
    "http://fcm.googleapis.com/fcm/send/abc",
    "https://fcm.googleapis.com:8443/fcm/send/abc",
    "https://evil.example/fcm.googleapis.com",
    "https://fcm.googleapis.com.evil.example/x",
    "https://user:pw@fcm.googleapis.com/x",
  ])("refuses %s", (e) => {
    expect(isAllowedPushEndpoint(e)).toBe(false);
    expect(
      pushSubscriptionSchema.safeParse({ endpoint: e, keys: { p256dh: "k", auth: "a" } }).success,
    ).toBe(false);
  });
});

describe("S-08 venue map link must be a map", () => {
  it.each([
    "https://maps.app.goo.gl/AbC123",
    "https://goo.gl/maps/xyz",
    "https://www.google.com/maps/place/Town+Hall/@11.87,75.37,17z",
    "https://maps.google.com/?q=11.8745,75.3704",
    "https://www.google.co.in/maps/search/?api=1&query=11,75",
    "https://maps.apple.com/?ll=11.87,75.37",
    "https://www.openstreetmap.org/#map=17/11.87/75.37",
  ])("accepts %s", (u) => expect(isTrustedMapsUrl(u)).toBe(true));
  it.each([
    "https://evil.example/maps",
    "https://www.google.com/url?q=https://evil.example",
    "https://goo.gl/abc",
    "http://maps.google.com/?q=1,2",
    "https://maps.google.com.evil.example/",
    "javascript:alert(1)",
  ])("refuses %s", (u) => {
    expect(isTrustedMapsUrl(u)).toBe(false);
    const r = eventInputSchema.safeParse({ ...eventData(T0), mapsUrl: u });
    expect(r.success).toBe(false);
    expect(r.error?.issues.some((i) => i.path[0] === "mapsUrl" && i.message === "MAPS_URL")).toBe(
      true,
    );
  });
});

describe("S-07 Maps short-link resolver (SSRF)", () => {
  const ok = (location: string, status = 302) =>
    new Response(null, { status, headers: { location } });
  it("stops at non-default ports, credentials and non-Google redirects", async () => {
    for (const loc of [
      "https://www.google.com:8080/maps/@11.8,75.3,17z",
      "https://u:p@www.google.com/maps/@11.8,75.3,17z",
      "https://169.254.169.254/maps/@11.8,75.3,17z",
      "http://www.google.com/maps/@11.8,75.3,17z",
    ]) {
      const f = vi.fn().mockResolvedValueOnce(ok(loc));
      expect(await resolveMapsLink("https://maps.app.goo.gl/abc", f)).toBeNull();
      expect(f).toHaveBeenCalledTimes(1);
    }
  });
  it("never reads response bodies and follows at most 4 hops", async () => {
    const cancel = vi.fn().mockResolvedValue(undefined);
    const f = vi.fn().mockImplementation(async () => {
      const r = ok("https://maps.app.goo.gl/again");
      Object.defineProperty(r, "body", { value: { cancel } });
      return r;
    });
    expect(await resolveMapsLink("https://maps.app.goo.gl/abc", f)).toBeNull();
    expect(f).toHaveBeenCalledTimes(4);
    expect(cancel).toHaveBeenCalledTimes(4);
  });
  it("gives every hop a timeout signal", async () => {
    const f = vi.fn().mockResolvedValueOnce(ok("https://www.google.com/maps/@11.87,75.37,17z"));
    const r = await resolveMapsLink("https://maps.app.goo.gl/abc", f);
    expect(r).toMatchObject({ lat: 11.87, lng: 75.37 });
    expect(f.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
    expect(f.mock.calls[0][1].redirect).toBe("manual");
  });
});

describe("S-05 session revocation (token carries sessionVersion)", () => {
  it("round-trips sv; legacy tokens read as version 0", async () => {
    const t = await signSessionToken("u1", new Date(), 3);
    expect(await verifySessionToken(t)).toEqual({ userId: "u1", sessionVersion: 3 });
    const legacy = await signSessionToken("u1");
    expect((await verifySessionToken(legacy))?.sessionVersion).toBe(0);
  });
});

describe("S-06 Firebase ID token checks", () => {
  beforeEach(() => {
    vi.stubEnv("FIREBASE_ADMIN_PROJECT_ID", "p");
    vi.stubEnv("FIREBASE_ADMIN_CLIENT_EMAIL", "e@p.iam.gserviceaccount.com");
    vi.stubEnv("FIREBASE_ADMIN_PRIVATE_KEY", "k");
    verifyIdToken.mockReset();
  });
  const now = new Date("2026-12-01T10:00:00Z");
  const nowS = now.getTime() / 1000;
  const v = new FirebaseVerifier(() => now);
  const body = { idToken: "x".repeat(40) };

  it("accepts a fresh phone sign-in and verifies with revocation check", async () => {
    verifyIdToken.mockResolvedValue({
      phone_number: "+919876543210",
      auth_time: nowS - 30,
      firebase: { sign_in_provider: "phone" },
    });
    await expect(v.verify(body)).resolves.toEqual({ phone: "+919876543210" });
    expect(verifyIdToken).toHaveBeenCalledWith(body.idToken, true);
  });
  it("refuses an old sign-in (replayed token)", async () => {
    verifyIdToken.mockResolvedValue({
      phone_number: "+919876543210",
      auth_time: nowS - MAX_AUTH_AGE_S - 1,
      firebase: { sign_in_provider: "phone" },
    });
    await expect(v.verify(body)).rejects.toMatchObject({ code: "INVALID_OTP" });
  });
  it("refuses non-phone providers and tokens without a phone", async () => {
    verifyIdToken.mockResolvedValue({
      phone_number: "+919876543210",
      auth_time: nowS,
      firebase: { sign_in_provider: "anonymous" },
    });
    await expect(v.verify(body)).rejects.toMatchObject({ code: "INVALID_OTP" });
    verifyIdToken.mockResolvedValue({ auth_time: nowS, firebase: { sign_in_provider: "phone" } });
    await expect(v.verify(body)).rejects.toMatchObject({ code: "INVALID_PHONE" });
  });
  it("maps verification failures (wrong project / expired / forged) to INVALID_OTP", async () => {
    verifyIdToken.mockRejectedValue(new Error("Firebase ID token has incorrect 'aud' claim"));
    await expect(v.verify(body)).rejects.toMatchObject({ code: "INVALID_OTP" });
  });
});

describe("S-13 logs never carry phone numbers or tokens", () => {
  it("redacts", () => {
    const s = redact(
      "Invalid prisma.user.create() { phone: '+919876543210' } token eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.abcdefghijklmnop and 98765 43210",
    );
    expect(s).not.toMatch(/98765/);
    expect(s).not.toMatch(/eyJ/);
    expect(s).toContain("[phone]");
  });
});

describe("S-10 IST parsing never depends on the server time zone", () => {
  it("accepts seconds and rejects impossible dates", () => {
    expect(parseIstLocal("2026-12-12T18:30:00")?.toISOString()).toBe("2026-12-12T13:00:00.000Z");
    expect(parseIstLocal("2026-12-12T00:15")?.toISOString()).toBe("2026-12-11T18:45:00.000Z");
    expect(parseIstLocal("2026-02-31T10:00")).toBeNull();
    expect(parseIstLocal("2026-12-12T24:00")).toBeNull();
  });
  it("the event schema reads zone-less times as IST, not server time", () => {
    const d = eventInputSchema.parse({
      ...eventData(T0),
      reportAt: "2026-12-12T18:30:00",
      endAt: "2026-12-12T23:30",
    });
    expect(d.reportAt.toISOString()).toBe("2026-12-12T13:00:00.000Z");
    expect(d.endAt.toISOString()).toBe("2026-12-12T18:00:00.000Z");
    const bad = eventInputSchema.safeParse({ ...eventData(T0), reportAt: "2026-02-31T18:30" });
    expect(bad.success).toBe(false);
  });
});

describe("S-04 security headers", () => {
  it("CSP: nonce + strict-dynamic, no eval in prod, no framing, Firebase/OSM allowed", () => {
    const csp = buildCsp({ nonce: "abc" });
    expect(csp).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic'");
    expect(csp).not.toContain("unsafe-eval");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("https://*.googleapis.com");
    expect(csp).toContain("https://*.firebaseapp.com");
    expect(csp).toContain("https://*.tile.openstreetmap.org");
    expect(csp).toMatch(/frame-src [^;]*https:\/\/www\.google\.com/);
    expect(buildCsp({ nonce: "abc", dev: true })).toContain("'unsafe-eval'");
  });
  it("HSTS only in production; geolocation limited to self", () => {
    const prod = Object.fromEntries(
      staticSecurityHeaders({ production: true }).map((h) => [h.key, h.value]),
    );
    expect(prod["Strict-Transport-Security"]).toMatch(/max-age=\d{8}/);
    expect(prod["X-Content-Type-Options"]).toBe("nosniff");
    expect(prod["Permissions-Policy"]).toContain("geolocation=(self)");
    expect(prod["X-Frame-Options"]).toBe("DENY");
    const dev = staticSecurityHeaders({ production: false }).map((h) => h.key);
    expect(dev).not.toContain("Strict-Transport-Security");
  });
});

describe("S-15 Inngest dev mode (unsigned requests) is off on Vercel production", () => {
  it("ignores INNGEST_DEV in production", () => {
    expect(inngestDevMode({ INNGEST_DEV: "1", VERCEL_ENV: "production" } as never)).toBe(false);
    expect(inngestDevMode({ INNGEST_DEV: "1" } as never)).toBe(true);
    expect(inngestDevMode({} as never)).toBe(false);
  });
});

describe("with database", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("S-01 rate limiter: fixed window per key, resets, purges", async () => {
    const db = testDb();
    const rule = { name: "t", limit: 3, windowSec: 60 };
    const t = new Date("2026-12-01T00:00:00Z");
    const res = [];
    for (let i = 0; i < 4; i++) res.push((await hitRateLimit(db, rule, "u1", t)).allowed);
    expect(res).toEqual([true, true, true, false]);
    expect((await hitRateLimit(db, rule, "u2", t)).allowed).toBe(true); // separate key
    await expect(enforceRateLimit(db, rule, "u1", t)).rejects.toMatchObject({
      code: "RATE_LIMITED",
      meta: { retryAfterS: 60 },
    });
    const later = new Date(t.getTime() + 61_000);
    expect(await hitRateLimit(db, rule, "u1", later)).toMatchObject({ allowed: true, count: 1 });
    expect(await purgeRateLimits(db, new Date(t.getTime() + 3600_000))).toBe(2);
  });

  it("S-01 rate limiter is atomic under concurrency", async () => {
    const db = testDb();
    const rule = { name: "par", limit: 10, windowSec: 60 };
    const t = new Date("2026-12-01T00:00:00Z");
    const r = await Promise.all(
      Array.from({ length: 25 }, () => hitRateLimit(db, rule, "same", t)),
    );
    expect(r.filter((x) => x.allowed)).toHaveLength(10);
    expect(new Set(r.map((x) => x.count)).size).toBe(25);
  });

  it("S-02 push subscriptions are capped per user", async () => {
    const db = testDb();
    const u = await createUser(db);
    for (let i = 0; i < MAX_PUSH_SUBS_PER_USER + 3; i++) {
      await savePushSubscription(db, u.id, {
        endpoint: `https://fcm.googleapis.com/fcm/send/${i}`,
        p256dh: "k",
        auth: "a",
      });
    }
    const subs = await db.pushSubscription.findMany({ where: { userId: u.id } });
    expect(subs).toHaveLength(MAX_PUSH_SUBS_PER_USER);
    expect(subs.map((s) => s.endpoint)).toContain(
      `https://fcm.googleapis.com/fcm/send/${MAX_PUSH_SUBS_PER_USER + 2}`,
    );
  });

  it("S-12 account deletion: random placeholder, GPS fixes wiped, sessions revoked", async () => {
    const t = makeCtx(T0);
    const db = testDb();
    const { owner, caterer } = await createCatererWithOwner(t.ctx);
    const event = await createTestEvent(t.ctx, owner.id, caterer.id, {
      reportAt: addHours(T0, 2),
    });
    const w = await createWorker(db);
    const c = await claimShift(t.ctx, { userId: w.id, roleId: event.roles[0].id });
    t.clock.set(addHours(T0, 1.5));
    await checkIn(t.ctx, { userId: w.id, claimId: c.claimId, lat: VENUE.lat, lng: VENUE.lng });
    const w2 = await createWorker(db, { name: "Other" });
    await deleteAccount(t.ctx, { userId: w.id });
    await deleteAccount(t.ctx, { userId: w2.id });
    const [u1, u2] = await Promise.all([
      db.user.findUniqueOrThrow({ where: { id: w.id } }),
      db.user.findUniqueOrThrow({ where: { id: w2.id } }),
    ]);
    expect(u1.phone).toMatch(/^deleted:[0-9a-f]{32}$/);
    expect(u1.phone).not.toBe(u2.phone);
    expect(u1.sessionVersion).toBe(1);
    const claim = await db.claim.findUniqueOrThrow({ where: { id: c.claimId } });
    expect(claim.status).toBe("CHECKED_IN"); // the caterer's record stays…
    expect(claim.checkInLat).toBeNull(); // …without the location
    expect(claim.checkInLng).toBeNull();
  });

  it("S-18 claims racing an event cancellation never survive on the cancelled event", async () => {
    const t = makeCtx(T0);
    const db = testDb();
    const { owner, caterer } = await createCatererWithOwner(t.ctx);
    const event = await createTestEvent(t.ctx, owner.id, caterer.id, {
      roles: [{ name: "Server", headcount: 50, payPerHead: 600 }],
    });
    const workers = await Promise.all(Array.from({ length: 20 }, () => createWorker(db)));
    await Promise.allSettled([
      ...workers
        .slice(0, 10)
        .map((w) => claimShift(t.ctx, { userId: w.id, roleId: event.roles[0].id })),
      cancelEvent(t.ctx, { actorId: owner.id, eventId: event.id }),
      ...workers
        .slice(10)
        .map((w) => claimShift(t.ctx, { userId: w.id, roleId: event.roles[0].id })),
    ]);
    const live = await db.claim.count({
      where: { eventId: event.id, status: { in: ["CONFIRMED", "RECONFIRMED", "WAITLISTED"] } },
    });
    expect((await db.event.findUniqueOrThrow({ where: { id: event.id } })).status).toBe(
      "CANCELLED",
    );
    expect(live).toBe(0);
  });

  it("S-11 a supervisor can't mark their own attendance (score integrity)", async () => {
    const t = makeCtx(T0);
    const db = testDb();
    const { owner, caterer } = await createCatererWithOwner(t.ctx);
    const event = await createTestEvent(t.ctx, owner.id, caterer.id, {
      reportAt: addHours(T0, 2),
    });
    const sup = await createWorker(db, { name: "Captain" });
    await db.member.create({ data: { catererId: caterer.id, userId: sup.id, role: "SUPERVISOR" } });
    const c = await claimShift(t.ctx, { userId: sup.id, roleId: event.roles[0].id });
    t.clock.set(addHours(T0, 1.5));
    await expect(
      markAttendance(t.ctx, { actorId: sup.id, claimId: c.claimId, attended: true }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      addWorkerByPhone(t.ctx, {
        actorId: sup.id,
        eventId: event.id,
        roleId: event.roles[0].id,
        phone: sup.phone,
        arrived: true,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    // The owner can mark the supervisor.
    await expect(
      markAttendance(t.ctx, { actorId: owner.id, claimId: c.claimId, attended: true }),
    ).resolves.toMatchObject({ status: "CHECKED_IN" });
  });

  it("S-11 a caterer can't sink a stranger's score by adding them by phone and marking no-show", async () => {
    const t = makeCtx(T0);
    const db = testDb();
    const { owner, caterer } = await createCatererWithOwner(t.ctx);
    const victim = await createWorker(db, { name: "Victim" });
    for (let i = 0; i < 3; i++) {
      const e = await createTestEvent(t.ctx, owner.id, caterer.id, {
        reportAt: addHours(t.clock.now(), 2),
      });
      const added = await addWorkerByPhone(t.ctx, {
        actorId: owner.id,
        eventId: e.id,
        roleId: e.roles[0].id,
        phone: victim.phone,
      });
      t.clock.advance(1.5 * 3600_000);
      await markAttendance(t.ctx, { actorId: owner.id, claimId: added.claimId, attended: false });
      t.clock.advance(10 * 3600_000);
      await completeEvent(t.ctx, { eventId: e.id });
    }
    const s = await recomputeWorkerScore(db, victim.id);
    expect(s.noShow).toBe(0);
    expect(s.score).toBeNull();
    // A no-show on a shift they claimed themselves still counts.
    const e = await createTestEvent(t.ctx, owner.id, caterer.id, {
      reportAt: addHours(t.clock.now(), 2),
    });
    const own = await claimShift(t.ctx, { userId: victim.id, roleId: e.roles[0].id });
    t.clock.advance(1.5 * 3600_000);
    await markAttendance(t.ctx, { actorId: owner.id, claimId: own.claimId, attended: false });
    t.clock.advance(10 * 3600_000);
    await completeEvent(t.ctx, { eventId: e.id });
    expect((await recomputeWorkerScore(db, victim.id)).noShow).toBe(1);
  });

  it("S-01 rate rules are sane", () => {
    for (const r of Object.values(RATE_RULES)) {
      expect(r.limit).toBeGreaterThan(0);
      expect(r.windowSec).toBeGreaterThanOrEqual(60);
    }
  });
});
