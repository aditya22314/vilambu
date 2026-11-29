import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deleteAccount } from "@/server/services/account";
import { claimShift } from "@/server/services/claims";
import { addMember } from "@/server/services/caterers";
import { buildAttendanceCsv, csvCell, exportEventCsv } from "@/server/services/export";
import { MemoryProvider, renderNotice, sendNotice, type Notice } from "@/server/services/notify";
import {
  composeRemindMessage,
  composeShareMessage,
  remindUrl,
  waChatUrl,
  waShareUrl,
} from "@/server/services/whatsapp";
import { signSessionToken, verifySessionToken } from "@/server/auth/token";
import { DevBypassVerifier, verifierFor, FirebaseVerifier } from "@/server/auth/verifiers";
import { getShiftPage } from "@/server/queries/shift";
import { normalizeIndianPhone } from "@/lib/phone";
import { formatIsoLocal, parseIstLocal } from "@/lib/time";
import { resetDb, testDb } from "./helpers/db";
import { makeCtx } from "./helpers/ctx";
import {
  createCatererWithOwner,
  createTestEvent,
  createUser,
  createWorker,
} from "./helpers/fixtures";

const T0 = new Date("2026-12-01T04:30:00.000Z");

describe("phone + time utils", () => {
  it("normalises Indian mobiles to E.164", () => {
    for (const v of [
      "9876543210",
      "+91 98765 43210",
      "09876543210",
      "919876543210",
      "+91-98765-43210",
    ]) {
      expect(normalizeIndianPhone(v)).toBe("+919876543210");
    }
    for (const v of ["12345", "5876543210", "+1 415 555 0100", ""])
      expect(normalizeIndianPhone(v)).toBeNull();
  });

  it("parses datetime-local as IST", () => {
    const d = parseIstLocal("2026-12-12T19:30")!;
    expect(d.toISOString()).toBe("2026-12-12T14:00:00.000Z");
    expect(formatIsoLocal(d)).toBe("2026-12-12 19:30");
  });
});

describe("session tokens", () => {
  it("round-trips and rejects tampering", async () => {
    const tok = await signSessionToken("user_1");
    expect(await verifySessionToken(tok)).toEqual({ userId: "user_1", sessionVersion: 0 });
    expect(await verifySessionToken(tok.slice(0, -2) + "xx")).toBeNull();
    expect(await verifySessionToken("garbage")).toBeNull();
  });

  it("expires after 90 days", async () => {
    const tok = await signSessionToken("u", new Date(Date.now() - 91 * 86_400_000));
    expect(await verifySessionToken(tok)).toBeNull();
  });
});

describe("phone verifiers", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("dev bypass accepts OTP 000000 only", async () => {
    vi.stubEnv("AUTH_DEV_BYPASS", "true");
    vi.stubEnv("NODE_ENV", "development");
    const v = verifierFor({ phone: "9876543210", otp: "000000" });
    expect(v).toBeInstanceOf(DevBypassVerifier);
    expect(await v.verify({ phone: "9876543210", otp: "000000" })).toEqual({
      phone: "+919876543210",
    });
    await expect(v.verify({ phone: "9876543210", otp: "123456" })).rejects.toMatchObject({
      code: "INVALID_OTP",
    });
  });

  it("dev bypass is impossible in production even if the flag is set", async () => {
    vi.stubEnv("AUTH_DEV_BYPASS", "true");
    vi.stubEnv("NODE_ENV", "production");
    expect(verifierFor({ phone: "9876543210", otp: "000000" })).toBeInstanceOf(FirebaseVerifier);
    await expect(
      new DevBypassVerifier().verify({ phone: "9876543210", otp: "000000" }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("firebase verifier reports AUTH_UNAVAILABLE when not configured", async () => {
    vi.stubEnv("FIREBASE_ADMIN_PROJECT_ID", "");
    await expect(new FirebaseVerifier().verify({ idToken: "x".repeat(40) })).rejects.toMatchObject({
      code: "AUTH_UNAVAILABLE",
    });
  });
});

describe("WhatsApp composer", () => {
  const info = {
    code: "ABC234",
    title: "Nikah reception",
    venueName: "Town Hall",
    reportAt: new Date("2026-12-12T12:30:00Z"),
    endAt: new Date("2026-12-12T17:30:00Z"),
    dressCode: "White shirt",
    dropNote: "Bus stand drop",
    catererName: "Malabar Caterers",
    roles: [
      { name: "Server", headcount: 30, payPerHead: 600, filled: 12 },
      { name: "Counter", headcount: 4, payPerHead: 700 },
    ],
  };

  it("builds Malayalam and English messages with times, roles, drop note and link", () => {
    const en = composeShareMessage(info, "en", "https://v.app");
    expect(en).toContain("*Malabar Caterers* needs staff");
    expect(en).toContain("6:00");
    expect(en).toContain("11:00");
    expect(en).toContain("• Server: 18 needed — ₹600");
    expect(en).toContain("Drop-off: Bus stand drop");
    expect(en.trim().endsWith("https://v.app/s/ABC234")).toBe(true);
    const ml = composeShareMessage(info, "ml", "https://v.app");
    expect(ml).toContain("വിളമ്പാൻ ആളെ വേണം");
    expect(ml).toContain("• Counter: 4 പേർ — ₹700");
  });

  it("wa.me URLs are encoded", () => {
    expect(waShareUrl("a b&c")).toBe("https://wa.me/?text=a%20b%26c");
    expect(waChatUrl("+919876543210", "hi")).toBe("https://wa.me/919876543210?text=hi");
    const url = remindUrl(
      {
        phone: "+919876543210",
        name: "Anu",
        title: "Wedding",
        reportAt: info.reportAt,
        claimId: "c1",
      },
      "en",
      "https://v.app",
    );
    expect(url.startsWith("https://wa.me/919876543210?text=")).toBe(true);
    expect(decodeURIComponent(url.split("text=")[1])).toContain("https://v.app/me/claims/c1");
    expect(
      composeRemindMessage(
        { name: "Anu", title: "W", reportAt: info.reportAt, claimId: "c" },
        "ml",
      ),
    ).toContain("നമസ്കാരം Anu");
  });
});

describe("CSV export", () => {
  it("escapes quotes/commas/newlines and neutralises formulas", () => {
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("+91 98")).toBe("'+91 98");
    expect(csvCell(null)).toBe("");
  });

  it("has BOM, headers and IST times", () => {
    const csv = buildAttendanceCsv([
      {
        name: "അനു",
        phone: "+919876543210",
        role: "Server",
        status: "CHECKED_IN",
        checkedInAt: new Date("2026-12-12T12:35:00Z"),
        flagged: true,
        pay: 600,
      },
    ]);
    expect(
      csv.startsWith("﻿Name,Phone,Role,Status,Check-in time (IST),Flagged,Pay (INR)\r\n"),
    ).toBe(true);
    expect(csv).toContain("അനു,'+919876543210,Server,CHECKED_IN,2026-12-12 18:05,yes,600");
  });
});

describe("with database", () => {
  beforeEach(async () => {
    await resetDb();
  });

  it("notifications render per locale, dedupe, and drop 404/410 subscriptions", async () => {
    const db = testDb();
    const u = await db.user.create({ data: { phone: "+919811111111", locale: "en" } });
    await db.pushSubscription.createMany({
      data: [
        { userId: u.id, endpoint: "https://push.example/ok", p256dh: "k", auth: "a" },
        { userId: u.id, endpoint: "https://push.example/gone", p256dh: "k", auth: "a" },
      ],
    });
    const provider = new MemoryProvider();
    provider.gone.add("https://push.example/gone");
    const notice: Notice = {
      userId: u.id,
      kind: "reconfirm",
      claimId: "c1",
      url: "/me/claims/c1",
      vars: { title: "Wedding", at: new Date("2026-12-12T12:30:00Z") },
      dedupeKey: "reconfirm:c1:v1",
    };
    expect(await sendNotice(db, provider, notice)).toBe(true);
    expect(await sendNotice(db, provider, notice)).toBe(false); // deduped
    expect(provider.sent).toHaveLength(1);
    expect(provider.sent[0].payload.body).toContain("Still coming to Wedding");
    expect(provider.sent[0].payload.url).toBe("/me/claims/c1");
    expect(await db.pushSubscription.count({ where: { userId: u.id } })).toBe(1);
    expect(renderNotice(notice, "ml").title).toBe("ഇപ്പോഴും വരുന്നുണ്ടോ?");
  });

  it("account deletion anonymises, cancels future claims, deletes push subs; sole owner refused", async () => {
    const t = makeCtx(T0);
    const { owner, caterer } = await createCatererWithOwner(t.ctx);
    const e = await createTestEvent(t.ctx, owner.id, caterer.id, {
      roles: [{ name: "Server", headcount: 1, payPerHead: 500 }],
    });
    const w = await createWorker(testDb(), { name: "Anu" });
    const next = await createWorker(testDb());
    const c = await claimShift(t.ctx, { userId: w.id, roleId: e.roles[0].id });
    const c2 = await claimShift(t.ctx, { userId: next.id, roleId: e.roles[0].id });
    await testDb().pushSubscription.create({
      data: { userId: w.id, endpoint: "https://p/1", p256dh: "k", auth: "a" },
    });

    const r = await deleteAccount(t.ctx, { userId: w.id });
    expect(r.cancelledClaims).toBe(1);
    const u = await testDb().user.findUniqueOrThrow({ where: { id: w.id } });
    expect(u.phone.startsWith("deleted:")).toBe(true);
    expect(u.name).toBeNull();
    expect(u.deletedAt).toEqual(T0);
    expect(await testDb().pushSubscription.count({ where: { userId: w.id } })).toBe(0);
    expect(await testDb().workerProfile.count({ where: { userId: w.id } })).toBe(0);
    expect((await testDb().claim.findUniqueOrThrow({ where: { id: c.claimId } })).status).toBe(
      "CANCELLED",
    );
    expect((await testDb().claim.findUniqueOrThrow({ where: { id: c2.claimId } })).status).toBe(
      "CONFIRMED",
    );
    // anonymised phone is hidden in the CSV
    const { csv } = await exportEventCsv(t.ctx, { actorId: owner.id, eventId: e.id });
    expect(csv).not.toContain("deleted:");

    await expect(deleteAccount(t.ctx, { userId: owner.id })).rejects.toMatchObject({
      code: "SOLE_OWNER",
    });
    await addMember(t.ctx, {
      actorId: owner.id,
      catererId: caterer.id,
      phone: "9876599999",
      role: "OWNER",
    });
    await expect(deleteAccount(t.ctx, { userId: owner.id })).resolves.toBeTruthy();
  });

  it("shift page shows eligibility reasons", async () => {
    const t = makeCtx(T0);
    const { owner, caterer } = await createCatererWithOwner(t.ctx);
    const e = await createTestEvent(t.ctx, owner.id, caterer.id, {
      priorityMinScore: 0.9,
      priorityWindowMins: 30,
    });
    const anon = await getShiftPage(testDb(), e.code.toLowerCase(), null, T0);
    expect(anon?.eligibility.reason).toBe("UNAUTHENTICATED");
    expect(anon?.eligibility.opensForEveryoneAt).toEqual(new Date(T0.getTime() + 30 * 60_000));
    const noProfile = await createUser(testDb());
    expect((await getShiftPage(testDb(), e.code, noProfile.id, T0))?.eligibility.reason).toBe(
      "NEEDS_ONBOARDING",
    );
    const w = await createWorker(testDb());
    expect((await getShiftPage(testDb(), e.code, w.id, T0))?.eligibility.reason).toBe(
      "PRIORITY_WINDOW",
    );
    const later = new Date(T0.getTime() + 31 * 60_000);
    const ok = await getShiftPage(testDb(), e.code, w.id, later);
    expect(ok?.eligibility.canClaim).toBe(true);
    expect(ok?.roles[0]).toMatchObject({ filled: 0, headcount: 2, isFull: false });
    expect(await getShiftPage(testDb(), "ZZZZZZ", null)).toBeNull();
  });
});
