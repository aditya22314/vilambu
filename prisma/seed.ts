/**
 * Dev seed: 1 caterer (+ owner + supervisor), 2 upcoming events with roles, 60 fake workers,
 * some claims (incl. a full role with a waitlist).
 *
 *   npm run db:seed            (uses DATABASE_URL from .env.local)
 *
 * Login (dev bypass, OTP 000000):
 *   Owner       9000000002
 *   Supervisor  9000000003
 *   Admin       9000000001   (ADMIN_PHONES)
 *   Workers     9100000001 … 9100000060
 *
 * Note: worker history counters/scores are seeded directly for demo purposes; they are
 * recomputed from real claims the first time a worker's score is recalculated.
 */
import { config } from "dotenv";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import type { Ctx } from "../src/server/context";
import { claimShift } from "../src/server/services/claims";
import { createEvent } from "../src/server/services/events";
import { computeScore } from "../src/server/services/scoring";
import { AREAS } from "../src/lib/constants";
import { addDays, parseIstLocal } from "../src/lib/time";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

const db = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});
const ctx: Ctx = { db, now: () => new Date(), notify: async () => {}, emit: async () => {} };

const FIRST = [
  "Anu",
  "Arjun",
  "Fathima",
  "Rahul",
  "Sneha",
  "Nihal",
  "Aysha",
  "Vishnu",
  "Devika",
  "Shahid",
  "Akhil",
  "Riya",
];
const LAST = ["K", "P", "M", "T", "V", "N", "C", "R", "A", "S"];

function istDay(daysFromNow: number, hhmm: string): Date {
  const d = addDays(new Date(), daysFromNow);
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d);
  return parseIstLocal(`${ymd}T${hhmm}`)!;
}

async function main() {
  console.log("Clearing data…");
  await db.$executeRawUnsafe(
    `TRUNCATE "NotificationLog","PushSubscription","Payment","Claim","Role","Event","Member","Caterer","WorkerProfile","User" CASCADE`,
  );

  const now = new Date();
  const admin = await db.user.create({
    data: { phone: "+919000000001", name: "Vilambu Admin", locale: "en" },
  });
  const owner = await db.user.create({ data: { phone: "+919000000002", name: "Rasheed (Owner)" } });
  const supervisor = await db.user.create({
    data: { phone: "+919000000003", name: "Biju (Captain)" },
  });

  const caterer = await db.caterer.create({
    data: {
      name: "Malabar Wedding Caterers",
      area: "Kannur",
      district: "Kannur",
      planStatus: "TRIAL",
      trialEndsAt: addDays(now, 14),
      members: {
        create: [
          { userId: owner.id, role: "OWNER" },
          { userId: supervisor.id, role: "SUPERVISOR" },
        ],
      },
    },
  });

  console.log("Creating 60 workers…");
  const workers = [];
  for (let i = 1; i <= 60; i++) {
    const attended = i % 5 === 0 ? 0 : (i * 7) % 15;
    const noShow = i % 4 === 0 ? (i % 3) + 1 : i % 7 === 0 ? 1 : 0;
    const lateDrop = i % 6 === 0 ? 1 : 0;
    const user = await db.user.create({
      data: {
        phone: `+9191${String(i).padStart(8, "0")}`,
        name: `${FIRST[i % FIRST.length]} ${LAST[i % LAST.length]}`,
        locale: i % 3 === 0 ? "en" : "ml",
        worker: {
          create: {
            area: AREAS[i % (AREAS.length - 1)],
            adultConfirmedAt: now,
            consentAt: now,
            attendedCount: attended,
            noShowCount: noShow,
            lateDropCount: lateDrop,
            score: computeScore({ attended, noShow, lateDrop }),
          },
        },
      },
    });
    workers.push(user);
  }

  console.log("Creating events…");
  const wedding = await createEvent(ctx, {
    actorId: owner.id,
    catererId: caterer.id,
    data: {
      title: "Nikah reception — Shameer & Hiba",
      venueName: "Jawahar Auditorium, Kannur",
      venueAddress: "Fort Road, Kannur, Kerala 670001",
      mapsUrl: "https://maps.google.com/?q=11.8745,75.3704",
      venueLat: 11.8745,
      venueLng: 75.3704,
      reportAt: istDay(3, "10:30"),
      endAt: istDay(3, "16:00"),
      dressCode: "Black pants, white shirt, black shoes",
      dropNote: "Van drop to Kannur bus stand at 4:30 PM",
      notes: "Report to Biju at the kitchen entrance.",
      reconfirmLeadHours: 12,
      reconfirmWindowHours: 3,
      roles: [
        { name: "Server", headcount: 30, payPerHead: 650 },
        { name: "Counter", headcount: 4, payPerHead: 750 },
        { name: "Cleaning", headcount: 6, payPerHead: 600 },
      ],
    },
  });

  const housewarming = await createEvent(ctx, {
    actorId: owner.id,
    catererId: caterer.id,
    data: {
      title: "Housewarming lunch — Thalassery",
      venueName: "Private residence, Thalassery",
      venueLat: 11.7491,
      venueLng: 75.489,
      reportAt: istDay(6, "11:00"),
      endAt: istDay(6, "15:30"),
      dressCode: "White shirt",
      dropNote: "No drop — own transport",
      priorityMinScore: 0.9,
      priorityWindowMins: 30,
      reconfirmLeadHours: 12,
      reconfirmWindowHours: 3,
      roles: [
        { name: "Server", headcount: 8, payPerHead: 600 },
        { name: "Counter", headcount: 2, payPerHead: 700 },
      ],
    },
  });

  console.log("Creating claims…");
  const [server, counter, cleaning] = wedding.roles;
  // 32 claims on Server (30 confirmed + 2 waitlisted), 3 Counter, 4 Cleaning
  for (const w of workers.slice(0, 32)) await claimShift(ctx, { userId: w.id, roleId: server.id });
  for (const w of workers.slice(32, 35))
    await claimShift(ctx, { userId: w.id, roleId: counter.id });
  for (const w of workers.slice(35, 39))
    await claimShift(ctx, { userId: w.id, roleId: cleaning.id });
  // Housewarming (priority window): a few high-score workers
  const stars = await db.workerProfile.findMany({ where: { score: { gte: 0.9 } }, take: 5 });
  for (const s of stars) {
    const already = await db.claim.findFirst({
      where: { userId: s.userId, eventId: housewarming.id },
    });
    if (!already)
      await claimShift(ctx, { userId: s.userId, roleId: housewarming.roles[0].id }).catch(
        () => null,
      );
  }

  console.log("\nSeeded:");
  console.log(`  caterer   ${caterer.name} (${caterer.id})`);
  console.log(`  event 1   /s/${wedding.code}  ${wedding.title}`);
  console.log(`  event 2   /s/${housewarming.code}  ${housewarming.title}`);
  console.log(`  admin     ${admin.phone}  owner ${owner.phone}  supervisor ${supervisor.phone}`);
  console.log(`  workers   +919100000001 … +919100000060 (OTP 000000 in dev)`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
