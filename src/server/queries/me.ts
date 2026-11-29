import type { PrismaClient } from "@/generated/prisma/client";
import { RULES } from "../config";
import { checkInWindow } from "../services/checkin";
import { waitlistPositionOf } from "../services/claims";
import { CONFIRMED_LIKE, HOLDING_STATUSES } from "../services/shared";

/** /me — upcoming (endAt in future) and past shifts + score. */
export async function getMyShifts(db: PrismaClient, userId: string, now = new Date()) {
  const [profile, claims] = await Promise.all([
    db.workerProfile.findUnique({ where: { userId } }),
    db.claim.findMany({
      where: { userId },
      include: {
        role: { select: { name: true, payPerHead: true } },
        event: {
          select: {
            id: true,
            code: true,
            title: true,
            venueName: true,
            reportAt: true,
            endAt: true,
            status: true,
            caterer: { select: { name: true } },
          },
        },
      },
      orderBy: { event: { reportAt: "asc" } },
    }),
  ]);
  const upcoming = claims.filter((c) => c.event.endAt > now && c.event.status !== "CANCELLED");
  const past = claims
    .filter((c) => !(c.event.endAt > now && c.event.status !== "CANCELLED"))
    .reverse();
  return {
    profile: profile
      ? {
          area: profile.area,
          score: profile.score,
          attended: profile.attendedCount,
          noShow: profile.noShowCount,
          lateDrop: profile.lateDropCount,
          isNew: profile.score === null,
        }
      : null,
    upcoming,
    past,
  };
}

/** /me/claims/[id] — one claim with the actions currently allowed. */
export async function getClaimDetail(
  db: PrismaClient,
  userId: string,
  claimId: string,
  now = new Date(),
) {
  const claim = await db.claim.findUnique({
    where: { id: claimId },
    include: {
      role: true,
      event: { include: { caterer: { select: { name: true } } } },
    },
  });
  if (!claim || claim.userId !== userId) return null;
  const e = claim.event;
  const beforeStart = now < e.reportAt;
  const w = checkInWindow(e);
  const deadlineOk = !claim.reconfirmDeadline || now <= claim.reconfirmDeadline;
  return {
    claim,
    waitlistPosition: claim.status === "WAITLISTED" ? await waitlistPositionOf(db, claim) : null,
    actions: {
      canReconfirm:
        beforeStart &&
        claim.status === "CONFIRMED" &&
        claim.reconfirmDeadline !== null &&
        deadlineOk,
      canCancel: beforeStart && HOLDING_STATUSES.includes(claim.status) && e.status !== "CANCELLED",
      canCheckIn:
        CONFIRMED_LIKE.includes(claim.status) &&
        e.status !== "CANCELLED" &&
        now >= w.opensAt &&
        now <= w.closesAt,
      /** A flagged check-in the supervisor hasn't reviewed yet can be retried with GPS. */
      canRetryCheckIn:
        claim.status === "CHECKED_IN" &&
        claim.checkInFlagged &&
        !claim.checkInReviewedAt &&
        e.status !== "CANCELLED" &&
        now <= w.closesAt,
      checkInOpensAt: w.opensAt,
      checkInRadiusM: RULES.CHECKIN_RADIUS_M,
    },
  };
}
