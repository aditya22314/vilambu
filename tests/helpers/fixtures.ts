import type { PrismaClient } from "@/generated/prisma/client";
import type { Ctx } from "@/server/context";
import { createCaterer } from "@/server/services/caterers";
import { createEvent } from "@/server/services/events";
import { addHours } from "@/lib/time";

let phoneSeq = 0;
export function nextPhone() {
  phoneSeq++;
  return `+9198${String(phoneSeq).padStart(8, "0")}`;
}

export async function createUser(db: PrismaClient, opts: { name?: string; phone?: string } = {}) {
  return db.user.create({
    data: { phone: opts.phone ?? nextPhone(), name: opts.name ?? "Test User" },
  });
}

/** User + WorkerProfile with optional history counters / score. */
export async function createWorker(
  db: PrismaClient,
  opts: {
    name?: string;
    score?: number | null;
    attended?: number;
    noShow?: number;
    lateDrop?: number;
  } = {},
) {
  const user = await createUser(db, { name: opts.name ?? "Worker" });
  await db.workerProfile.create({
    data: {
      userId: user.id,
      area: "Kannur",
      adultConfirmedAt: new Date(),
      consentAt: new Date(),
      attendedCount: opts.attended ?? 0,
      noShowCount: opts.noShow ?? 0,
      lateDropCount: opts.lateDrop ?? 0,
      score: opts.score ?? null,
    },
  });
  return user;
}

export async function createCatererWithOwner(ctx: Ctx) {
  const owner = await createUser(ctx.db, { name: "Owner" });
  const caterer = await createCaterer(ctx, {
    userId: owner.id,
    name: "Malabar Caterers",
    area: "Kannur",
  });
  return { owner, caterer };
}

export const VENUE = { lat: 11.8745, lng: 75.3704 }; // Kannur

export function eventData(
  now: Date,
  overrides: Partial<{
    reportAt: Date;
    endAt: Date;
    roles: { id?: string; name: string; headcount: number; payPerHead: number }[];
    priorityMinScore: number | null;
    priorityWindowMins: number | null;
    opensAt: Date | null;
    reconfirmLeadHours: number;
    reconfirmWindowHours: number;
    title: string;
  }> = {},
) {
  const reportAt = overrides.reportAt ?? addHours(now, 48);
  return {
    title: overrides.title ?? "Wedding at Town Hall",
    venueName: "Town Hall, Kannur",
    venueLat: VENUE.lat,
    venueLng: VENUE.lng,
    reportAt,
    endAt: overrides.endAt ?? addHours(reportAt, 5),
    dressCode: "Black pants, white shirt",
    dropNote: "Drop to Kannur bus stand",
    reconfirmLeadHours: overrides.reconfirmLeadHours ?? 12,
    reconfirmWindowHours: overrides.reconfirmWindowHours ?? 3,
    priorityMinScore: overrides.priorityMinScore ?? null,
    priorityWindowMins: overrides.priorityWindowMins ?? null,
    opensAt: overrides.opensAt ?? null,
    roles: overrides.roles ?? [{ name: "Server", headcount: 2, payPerHead: 600 }],
  };
}

export async function createTestEvent(
  ctx: Ctx,
  ownerId: string,
  catererId: string,
  overrides: Parameters<typeof eventData>[1] = {},
) {
  return createEvent(ctx, { actorId: ownerId, catererId, data: eventData(ctx.now(), overrides) });
}
