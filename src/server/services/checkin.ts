import type { ClaimStatus } from "@/generated/prisma/enums";
import type { Event } from "@/generated/prisma/client";
import type { Ctx } from "../context";
import { AppError } from "../errors";
import { RULES } from "../config";
import { haversineMeters } from "@/lib/geo";
import { addHours, addMinutes } from "@/lib/time";
import { recomputeWorkerScore } from "./scoring";
import { assertEventAccess, CONFIRMED_LIKE } from "./shared";

/** Check-in window: reportAt − 60 min … endAt (Spec 7.5). */
export function checkInWindow(e: Pick<Event, "reportAt" | "endAt">) {
  return { opensAt: addMinutes(e.reportAt, -RULES.CHECKIN_OPENS_BEFORE_MIN), closesAt: e.endAt };
}

/** Supervisor may correct attendance until endAt + 48 h (Spec 7.6). */
export function correctionDeadline(e: Pick<Event, "endAt">) {
  return addHours(e.endAt, RULES.CORRECTION_WINDOW_HOURS);
}

export interface CheckInResult {
  status: ClaimStatus;
  flagged: boolean;
  distanceM: number | null;
}

/**
 * Worker taps "I've arrived". With GPS within 300 m → CHECKED_IN; outside radius or no GPS →
 * CHECKED_IN with checkInFlagged for supervisor approval/rejection. A flagged, not-yet-reviewed
 * check-in can be retried with GPS (e.g. after walking in from the bus stop); within 300 m the
 * flag clears, otherwise the new distance is stored. Repeat taps are otherwise idempotent.
 */
export async function checkIn(
  ctx: Ctx,
  input: { userId: string; claimId: string; lat?: number | null; lng?: number | null },
): Promise<CheckInResult> {
  const now = ctx.now();
  const claim = await ctx.db.claim.findUnique({
    where: { id: input.claimId },
    include: { event: true },
  });
  if (!claim || claim.userId !== input.userId) throw new AppError("NOT_FOUND");
  const w = checkInWindow(claim.event);
  const hasGps =
    typeof input.lat === "number" &&
    typeof input.lng === "number" &&
    Number.isFinite(input.lat) &&
    Number.isFinite(input.lng);
  const distanceM = hasGps
    ? Math.round(
        haversineMeters(
          { lat: input.lat!, lng: input.lng! },
          { lat: claim.event.venueLat, lng: claim.event.venueLng },
        ),
      )
    : null;
  const flagged = distanceM === null || distanceM > RULES.CHECKIN_RADIUS_M;

  if (claim.status === "CHECKED_IN") {
    // Retry of a flagged check-in (tapped on the bus, or location was off the first time).
    // Only while unreviewed and only with a GPS fix; the original arrival time is kept.
    const canRetry =
      claim.checkInFlagged &&
      !claim.checkInReviewedAt &&
      hasGps &&
      claim.event.status !== "CANCELLED" &&
      now <= w.closesAt;
    if (canRetry) {
      const res = await ctx.db.claim.updateMany({
        where: {
          id: claim.id,
          status: "CHECKED_IN",
          checkInFlagged: true,
          checkInReviewedAt: null,
        },
        data: {
          checkInLat: input.lat,
          checkInLng: input.lng,
          checkInDistanceM: distanceM,
          checkInFlagged: flagged,
        },
      });
      if (res.count === 1) return { status: "CHECKED_IN", flagged, distanceM };
    }
    const fresh = await ctx.db.claim.findUniqueOrThrow({ where: { id: claim.id } });
    return {
      status: "CHECKED_IN",
      flagged: fresh.checkInFlagged,
      distanceM: fresh.checkInDistanceM,
    };
  }
  if (!CONFIRMED_LIKE.includes(claim.status)) throw new AppError("INVALID_STATUS");
  if (claim.event.status === "CANCELLED") throw new AppError("EVENT_NOT_OPEN");
  if (now < w.opensAt) throw new AppError("CHECKIN_TOO_EARLY", undefined, { opensAt: w.opensAt });
  if (now > w.closesAt) throw new AppError("CHECKIN_CLOSED");

  const res = await ctx.db.claim.updateMany({
    where: { id: claim.id, status: { in: CONFIRMED_LIKE } },
    data: {
      status: "CHECKED_IN",
      checkedInAt: now,
      checkInLat: hasGps ? input.lat : null,
      checkInLng: hasGps ? input.lng : null,
      checkInDistanceM: distanceM,
      checkInFlagged: flagged,
    },
  });
  if (res.count === 0) throw new AppError("INVALID_STATUS");
  return { status: "CHECKED_IN", flagged, distanceM };
}

/**
 * Supervisor marks a person attended (CHECKED_IN) or NO_SHOW by hand. Allowed from
 * check-in opening until endAt + 48 h. After completion it is a correction and scores recompute.
 */
export async function markAttendance(
  ctx: Ctx,
  input: { actorId: string; claimId: string; attended: boolean },
): Promise<{ status: ClaimStatus }> {
  const now = ctx.now();
  const claim = await ctx.db.claim.findUnique({ where: { id: input.claimId } });
  if (!claim) throw new AppError("NOT_FOUND");
  const event = await assertEventAccess(ctx.db, input.actorId, claim.eventId, RULES.ROSTER_ROLES);
  // Scores follow a worker across caterers: nobody may mark their own attendance.
  if (claim.userId === input.actorId) throw new AppError("FORBIDDEN", "self-marking");
  if (event.status === "CANCELLED") throw new AppError("EVENT_LOCKED");
  if (now < checkInWindow(event).opensAt) throw new AppError("CHECKIN_TOO_EARLY");
  if (now > correctionDeadline(event)) throw new AppError("CORRECTION_WINDOW_CLOSED");
  const allowed: ClaimStatus[] = ["CONFIRMED", "RECONFIRMED", "CHECKED_IN", "NO_SHOW"];
  if (!allowed.includes(claim.status)) throw new AppError("INVALID_STATUS");

  const status: ClaimStatus = input.attended ? "CHECKED_IN" : "NO_SHOW";
  // Conditional on the status we checked: a concurrent cancel/remove isn't overwritten.
  const res = await ctx.db.claim.updateMany({
    where: { id: claim.id, status: { in: allowed } },
    data: input.attended
      ? {
          status,
          checkedInAt: claim.checkedInAt ?? now,
          checkInFlagged: false,
          checkInReviewedAt: now,
          markedManually: true,
          markedById: input.actorId,
          noShowAt: null,
        }
      : {
          status,
          noShowAt: now,
          checkInFlagged: false,
          markedManually: true,
          markedById: input.actorId,
        },
  });
  if (res.count === 0) throw new AppError("INVALID_STATUS");
  await recomputeIfCompleted(ctx, event.id, claim.userId);
  return { status };
}

/**
 * Re-read the event status *after* the write: if completion ran in between, its own score
 * recompute may have missed this change.
 */
async function recomputeIfCompleted(ctx: Ctx, eventId: string, userId: string) {
  const e = await ctx.db.event.findUnique({ where: { id: eventId }, select: { status: true } });
  if (e?.status === "COMPLETED") await recomputeWorkerScore(ctx.db, userId);
}

/** Supervisor approves (stays CHECKED_IN) or rejects (→ NO_SHOW) a flagged check-in. */
export async function reviewFlaggedCheckIn(
  ctx: Ctx,
  input: { actorId: string; claimId: string; approve: boolean },
): Promise<{ status: ClaimStatus }> {
  const now = ctx.now();
  const claim = await ctx.db.claim.findUnique({ where: { id: input.claimId } });
  if (!claim) throw new AppError("NOT_FOUND");
  const event = await assertEventAccess(ctx.db, input.actorId, claim.eventId, RULES.ROSTER_ROLES);
  if (claim.userId === input.actorId) throw new AppError("FORBIDDEN", "self-review");
  if (claim.status !== "CHECKED_IN" || !claim.checkInFlagged) throw new AppError("INVALID_STATUS");
  if (now > correctionDeadline(event)) throw new AppError("CORRECTION_WINDOW_CLOSED");
  const status: ClaimStatus = input.approve ? "CHECKED_IN" : "NO_SHOW";
  const res = await ctx.db.claim.updateMany({
    where: { id: claim.id, status: "CHECKED_IN", checkInFlagged: true },
    data: {
      status,
      checkInFlagged: false,
      checkInReviewedAt: now,
      markedById: input.actorId,
      ...(input.approve ? {} : { noShowAt: now }),
    },
  });
  if (res.count === 0) throw new AppError("INVALID_STATUS");
  await recomputeIfCompleted(ctx, event.id, claim.userId);
  return { status };
}

/**
 * Completion at endAt + 2 h (Inngest): still CONFIRMED/RECONFIRMED → NO_SHOW, event → COMPLETED,
 * scores recompute for everyone who attended or no-showed. Idempotent.
 */
export async function completeEvent(
  ctx: Ctx,
  input: { eventId: string; version?: number; force?: boolean },
): Promise<{ completed: boolean; noShows: number }> {
  const now = ctx.now();
  const event = await ctx.db.event.findUnique({ where: { id: input.eventId } });
  if (!event) return { completed: false, noShows: 0 };
  if (input.version !== undefined && event.scheduleVersion !== input.version) {
    return { completed: false, noShows: 0 };
  }
  if (event.status === "COMPLETED" || event.status === "CANCELLED") {
    return { completed: false, noShows: 0 };
  }
  if (!input.force && now < addHours(event.endAt, RULES.COMPLETE_AFTER_END_HOURS)) {
    return { completed: false, noShows: 0 };
  }
  const { noShows, userIds } = await ctx.db.$transaction(async (tx) => {
    const r = await tx.claim.updateMany({
      where: { eventId: event.id, status: { in: CONFIRMED_LIKE } },
      data: { status: "NO_SHOW", noShowAt: now },
    });
    await tx.event.update({
      where: { id: event.id },
      data: { status: "COMPLETED", completedAt: now },
    });
    const affected = await tx.claim.findMany({
      where: { eventId: event.id, status: { in: ["CHECKED_IN", "NO_SHOW"] } },
      select: { userId: true },
    });
    return { noShows: r.count, userIds: affected.map((a) => a.userId) };
  });
  for (const id of new Set(userIds)) await recomputeWorkerScore(ctx.db, id);
  return { completed: true, noShows };
}
