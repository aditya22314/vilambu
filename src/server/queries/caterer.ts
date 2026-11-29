import type { PrismaClient } from "@/generated/prisma/client";
import { RULES } from "../config";
import { AppError } from "../errors";
import { manualUpiProvider, planState, priceFor } from "../services/billing";
import { correctionDeadline } from "../services/checkin";
import { roleFillCounts } from "../services/events";
import { qrSvg } from "../services/qr";
import { assertEventAccess, assertMember } from "../services/shared";
import {
  composeShareMessages,
  paymentScreenshotUrl,
  remindUrl,
  shiftUrl,
  waShareUrl,
} from "../services/whatsapp";

/** /c — caterer dashboard for one caterer: plan banner + events (upcoming first) with fill %. */
export async function getCatererDashboard(
  db: PrismaClient,
  userId: string,
  catererId: string,
  now = new Date(),
) {
  const member = await assertMember(db, userId, catererId);
  const caterer = await db.caterer.findUniqueOrThrow({ where: { id: catererId } });
  const events = await db.event.findMany({
    where: { catererId },
    include: { roles: true },
    orderBy: { reportAt: "asc" },
  });
  const rows = await Promise.all(
    events.map(async (e) => {
      const fill = await roleFillCounts(db, e.id);
      const total = e.roles.reduce((s, r) => s + r.headcount, 0);
      const filled = e.roles.reduce(
        (s, r) => s + Math.min(r.headcount, fill.get(r.id)?.filled ?? 0),
        0,
      );
      const waitlisted = e.roles.reduce((s, r) => s + (fill.get(r.id)?.waitlisted ?? 0), 0);
      return {
        id: e.id,
        code: e.code,
        title: e.title,
        venueName: e.venueName,
        reportAt: e.reportAt,
        endAt: e.endAt,
        status: e.status,
        total,
        filled,
        waitlisted,
        fillPct: total ? Math.round((filled / total) * 100) : 0,
      };
    }),
  );
  const upcoming = rows.filter((r) => r.endAt > now && r.status !== "CANCELLED");
  const past = rows.filter((r) => !(r.endAt > now && r.status !== "CANCELLED")).reverse();
  return { caterer, role: member.role, plan: planState(caterer, now), upcoming, past };
}

/** /c/events/[id] — live roster. Poll this (e.g. every 5 s) via a route handler or router.refresh(). */
export async function getEventRoster(
  db: PrismaClient,
  userId: string,
  eventId: string,
  locale: "ml" | "en",
  now = new Date(),
) {
  const event = await assertEventAccess(db, userId, eventId, RULES.ROSTER_ROLES);
  const full = await db.event.findUniqueOrThrow({
    where: { id: event.id },
    include: {
      caterer: { select: { id: true, name: true } },
      roles: { orderBy: { sortOrder: "asc" } },
      claims: {
        include: {
          user: {
            select: {
              id: true,
              name: true,
              phone: true,
              worker: {
                select: {
                  score: true,
                  attendedCount: true,
                  noShowCount: true,
                  lateDropCount: true,
                },
              },
            },
          },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  const fill = await roleFillCounts(db, event.id);
  const roles = full.roles.map((r) => {
    const claims = full.claims
      .filter((c) => c.roleId === r.id)
      .map((c) => ({
        id: c.id,
        status: c.status,
        createdAt: c.createdAt,
        reconfirmDeadline: c.reconfirmDeadline,
        checkedInAt: c.checkedInAt,
        checkInFlagged: c.checkInFlagged,
        checkInDistanceM: c.checkInDistanceM,
        addedManually: c.addedManually,
        lateDrop: c.lateDrop,
        user: {
          id: c.user.id,
          name: c.user.name,
          phone: c.user.phone,
          score: c.user.worker?.score ?? null,
        },
        remindUrl:
          c.status === "CONFIRMED" && !c.user.phone.startsWith("deleted:")
            ? remindUrl(
                {
                  phone: c.user.phone,
                  name: c.user.name,
                  title: full.title,
                  reportAt: full.reportAt,
                  claimId: c.id,
                },
                locale,
              )
            : null,
      }));
    const by = (s: string) => claims.filter((c) => c.status === s);
    return {
      id: r.id,
      name: r.name,
      headcount: r.headcount,
      payPerHead: r.payPerHead,
      counts: {
        filled: fill.get(r.id)?.filled ?? 0,
        confirmed: by("CONFIRMED").length,
        reconfirmed: by("RECONFIRMED").length,
        checkedIn: by("CHECKED_IN").length,
        flagged: claims.filter((c) => c.status === "CHECKED_IN" && c.checkInFlagged).length,
        waitlisted: by("WAITLISTED").length,
        noShow: by("NO_SHOW").length,
      },
      claims,
    };
  });
  const share = composeShareMessages({
    code: full.code,
    title: full.title,
    venueName: full.venueName,
    reportAt: full.reportAt,
    endAt: full.endAt,
    dressCode: full.dressCode,
    dropNote: full.dropNote,
    catererName: full.caterer.name,
    roles: roles.map((r) => ({
      name: r.name,
      headcount: r.headcount,
      payPerHead: r.payPerHead,
      filled: r.counts.filled,
    })),
  });
  return {
    event: full,
    roles,
    share: {
      url: shiftUrl(full.code),
      ml: share.ml,
      en: share.en,
      waMl: waShareUrl(share.ml),
      waEn: waShareUrl(share.en),
    },
    correctionDeadline: correctionDeadline(full),
    canCorrect: now <= correctionDeadline(full),
    exportUrl: `/api/c/events/${full.id}/export`,
  };
}

/** /c/settings — members + billing (OWNER sees billing; SUPERVISOR gets FORBIDDEN for billing). */
export async function getCatererSettings(
  db: PrismaClient,
  userId: string,
  catererId: string,
  locale: "ml" | "en",
  now = new Date(),
) {
  const member = await assertMember(db, userId, catererId);
  const caterer = await db.caterer.findUniqueOrThrow({
    where: { id: catererId },
    include: {
      members: {
        include: { user: { select: { id: true, name: true, phone: true } } },
        orderBy: { createdAt: "asc" },
      },
      payments: { orderBy: { recordedAt: "desc" }, take: 12 },
    },
  });
  const isOwner = member.role === "OWNER";
  const amount = priceFor(caterer.planTier);
  const intent = manualUpiProvider.createIntent({ catererId, amount });
  return {
    caterer: {
      id: caterer.id,
      name: caterer.name,
      area: caterer.area,
      district: caterer.district,
      upiNote: caterer.upiNote,
    },
    role: member.role,
    members: caterer.members.map((m) => ({ id: m.id, role: m.role, user: m.user })),
    billing: isOwner
      ? {
          plan: planState(caterer, now),
          tier: caterer.planTier,
          amount,
          upiUrl: intent.upiUrl,
          qrSvg: await qrSvg(intent.qrPayload),
          screenshotUrl: paymentScreenshotUrl(
            { amount, catererName: caterer.name, catererId },
            locale,
          ),
          payments: caterer.payments,
        }
      : null,
  };
}

/** Pick which caterer /c shows: ?caterer=<id> if a member, else the first membership. */
export function pickCatererId(memberships: { catererId: string }[], requested?: string | null) {
  if (requested && memberships.some((m) => m.catererId === requested)) return requested;
  return memberships[0]?.catererId ?? null;
}

export { AppError };
