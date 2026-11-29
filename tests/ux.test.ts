/**
 * Logic added by the UX review: claim intent after login, Maps link parsing/resolving, roster
 * search, promotion copy, network-safe actions, walk-in add + arrived.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { INTENT_TTL_MS, parseIntent, shiftCodeFromPath } from "@/lib/claim-intent";
import {
  coordsFromMapsUrl,
  isShortMapsLink,
  parseMapsShare,
  placeNameFromMapsUrl,
} from "@/lib/maps";
import { matchesQuery } from "@/lib/roster-search";
import { wasPromoted } from "@/lib/promotion";
import { callAction } from "@/lib/call-action";
import { formatDistance } from "@/lib/format";
import { resolveMapsLink } from "@/server/services/maps";
import { addWorkerByPhone } from "@/server/services/roster";
import { claimShift } from "@/server/services/claims";
import { addHours, addMinutes } from "@/lib/time";
import { resetDb, testDb } from "./helpers/db";
import { makeCtx } from "./helpers/ctx";
import { createCatererWithOwner, createTestEvent, createWorker } from "./helpers/fixtures";

describe("claim intent (resume booking after login)", () => {
  const now = 1_800_000_000_000;
  const raw = (o: object) =>
    JSON.stringify({ code: "ABC234", roleId: "r1", waitlist: false, at: now, ...o });

  it("returns the intent for the same shift within 30 minutes", () => {
    expect(parseIntent(raw({}), "abc234", now + 60_000)).toEqual({
      code: "ABC234",
      roleId: "r1",
      waitlist: false,
      at: now,
    });
  });
  it("ignores other shifts, stale, future-dated or malformed intents", () => {
    expect(parseIntent(raw({}), "ZZZ999", now)).toBeNull();
    expect(parseIntent(raw({}), "ABC234", now + INTENT_TTL_MS + 1)).toBeNull();
    expect(parseIntent(raw({ at: now + 10 * 60_000 }), "ABC234", now)).toBeNull();
    expect(parseIntent("{not json", "ABC234", now)).toBeNull();
    expect(parseIntent(JSON.stringify({ code: "ABC234" }), "ABC234", now)).toBeNull();
    expect(parseIntent(null, "ABC234", now)).toBeNull();
  });
  it("reads the shift code from an onboarding `next` path", () => {
    expect(shiftCodeFromPath("/s/ABC234")).toBe("ABC234");
    expect(shiftCodeFromPath("/s/ABC234?x=1")).toBe("ABC234");
    expect(shiftCodeFromPath("/me")).toBeNull();
    expect(shiftCodeFromPath("/s/")).toBeNull();
  });
});

describe("Google Maps links", () => {
  const full =
    "https://www.google.com/maps/place/Jawahar+Auditorium/@11.8700,75.3600,17z/data=!3m1!4b1!4m6!3m5!8m2!3d11.8712!4d75.3621";

  it("prefers the place marker over the viewport centre", () => {
    expect(coordsFromMapsUrl(full)).toEqual({ lat: 11.8712, lng: 75.3621 });
    expect(coordsFromMapsUrl("https://maps.google.com/?q=11.9,75.4")).toEqual({
      lat: 11.9,
      lng: 75.4,
    });
    expect(coordsFromMapsUrl("https://www.google.com/maps/@11.87,75.36,15z")).toEqual({
      lat: 11.87,
      lng: 75.36,
    });
    expect(coordsFromMapsUrl("https://maps.app.goo.gl/AbC")).toBeNull();
  });

  it("parses Google Maps share text into url, name and address", () => {
    expect(
      parseMapsShare("Jawahar Auditorium\nFort Rd, Kannur\nhttps://maps.app.goo.gl/AbC123"),
    ).toEqual({
      url: "https://maps.app.goo.gl/AbC123",
      name: "Jawahar Auditorium",
      address: "Fort Rd, Kannur",
    });
    expect(parseMapsShare("https://maps.app.goo.gl/AbC123")).toEqual({
      url: "https://maps.app.goo.gl/AbC123",
      name: null,
      address: null,
    });
    expect(parseMapsShare("just a hall name").url).toBeNull();
  });

  it("recognises short links and place names", () => {
    expect(isShortMapsLink("https://maps.app.goo.gl/AbC123")).toBe(true);
    expect(isShortMapsLink("https://goo.gl/maps/AbC123")).toBe(true);
    expect(isShortMapsLink("https://goo.gl/other")).toBe(false);
    expect(isShortMapsLink("http://maps.app.goo.gl/AbC123")).toBe(false);
    expect(isShortMapsLink(full)).toBe(false);
    expect(placeNameFromMapsUrl(full)).toBe("Jawahar Auditorium");
    expect(placeNameFromMapsUrl("https://www.google.com/maps/place/11.87,75.36/")).toBeNull();
  });

  it("resolves a short link by following Google redirects only", async () => {
    const hops: Record<string, string> = {
      "https://maps.app.goo.gl/AbC123":
        "https://www.google.com/maps/place/Hall/data=!3d11.8712!4d75.3621?g_st=aw",
    };
    const fetchImpl = vi.fn(async (url: string | URL | Request) => {
      const next = hops[String(url)];
      return new Response(null, {
        status: next ? 302 : 200,
        headers: next ? { location: next } : {},
      });
    }) as unknown as typeof fetch;
    expect(await resolveMapsLink("https://maps.app.goo.gl/AbC123", fetchImpl)).toEqual({
      url: "https://www.google.com/maps/place/Hall/data=!3d11.8712!4d75.3621?g_st=aw",
      lat: 11.8712,
      lng: 75.3621,
      name: "Hall",
    });
  });

  it("refuses non-Google redirects, non-short inputs and network errors", async () => {
    const evil = vi.fn(
      async () =>
        new Response(null, { status: 302, headers: { location: "https://169.254.169.254/x" } }),
    ) as unknown as typeof fetch;
    expect(await resolveMapsLink("https://maps.app.goo.gl/AbC123", evil)).toBeNull();
    const never = vi.fn() as unknown as typeof fetch;
    expect(await resolveMapsLink("https://example.com/maps", never)).toBeNull();
    expect(never).not.toHaveBeenCalled();
    const down = vi.fn(async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    expect(await resolveMapsLink("https://maps.app.goo.gl/AbC123", down)).toBeNull();
  });
});

describe("small UI helpers", () => {
  it("roster search matches names and phone digit runs", () => {
    const c = { user: { name: "Fathima K", phone: "+919876543210" } };
    expect(matchesQuery(c, "")).toBe(true);
    expect(matchesQuery(c, "fath")).toBe(true);
    expect(matchesQuery(c, "43210")).toBe(true);
    expect(matchesQuery(c, "98765 43")).toBe(true);
    expect(matchesQuery(c, "12")).toBe(false); // too few digits to search by phone
    expect(matchesQuery(c, "rahul")).toBe(false);
  });
  it("wasPromoted is true only when the spot came later than the booking", () => {
    const at = new Date("2026-12-01T10:00:00Z");
    expect(wasPromoted({ createdAt: at, confirmedAt: at })).toBe(false);
    expect(wasPromoted({ createdAt: at, confirmedAt: null })).toBe(false);
    expect(wasPromoted({ createdAt: at, confirmedAt: addHours(at, 3) })).toBe(true);
  });
  it("formatDistance", () => {
    expect(formatDistance(250)).toBe("250 m");
    expect(formatDistance(1840)).toBe("1.8 km");
  });
  it("callAction turns a dropped connection into NETWORK instead of throwing", async () => {
    await expect(
      callAction(async () => {
        throw new TypeError("Failed to fetch");
      }),
    ).resolves.toEqual({ ok: false, error: "NETWORK" });
    await expect(
      callAction(async () => {
        throw new Error("boom");
      }),
    ).resolves.toEqual({ ok: false, error: "INTERNAL" });
    await expect(callAction(async () => ({ ok: true as const, data: 1 }))).resolves.toEqual({
      ok: true,
      data: 1,
    });
    const redirect = Object.assign(new Error("NEXT_REDIRECT"), {
      digest: "NEXT_REDIRECT;replace;/x;307;",
    });
    await expect(
      callAction(async () => {
        throw redirect;
      }),
    ).rejects.toBe(redirect);
  });
});

describe("walk-in: add by phone and mark arrived", () => {
  beforeEach(async () => {
    await resetDb();
  });
  const T0 = new Date("2026-12-01T04:30:00.000Z");
  const REPORT = addHours(T0, 48);

  it("marks a walk-in arrived in one step once check-in is open; refuses earlier", async () => {
    const t = makeCtx(T0);
    const { owner, caterer } = await createCatererWithOwner(t.ctx);
    const event = await createTestEvent(t.ctx, owner.id, caterer.id, {
      reportAt: REPORT,
      roles: [{ name: "Server", headcount: 1, payPerHead: 600 }],
    });
    const regular = await createWorker(testDb());
    await claimShift(t.ctx, { userId: regular.id, roleId: event.roles[0].id });

    await expect(
      addWorkerByPhone(t.ctx, {
        actorId: owner.id,
        eventId: event.id,
        roleId: event.roles[0].id,
        phone: "9811100001",
        arrived: true,
        overCapacity: true,
      }),
    ).rejects.toMatchObject({ code: "CHECKIN_TOO_EARLY" });
    // nothing was added by the refused call
    expect(await testDb().claim.count({ where: { eventId: event.id } })).toBe(1);

    t.clock.set(addMinutes(REPORT, 10));
    const r = await addWorkerByPhone(t.ctx, {
      actorId: owner.id,
      eventId: event.id,
      roleId: event.roles[0].id,
      phone: "98111 00001",
      name: "Walk In",
      arrived: true,
      overCapacity: true,
    });
    expect(r.status).toBe("CHECKED_IN");
    const c = await testDb().claim.findUniqueOrThrow({ where: { id: r.claimId } });
    expect(c).toMatchObject({ addedManually: true, markedManually: true, checkInFlagged: false });
    expect(c.checkedInAt).toEqual(addMinutes(REPORT, 10));
  });
});
