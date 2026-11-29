import type { PrismaClient } from "@/generated/prisma/client";
import { AppError, isAppError, type ErrorCode } from "../errors";
import { assertClaimable, priorityWindowEndsAt, waitlistPositionOf } from "../services/claims";
import { roleFillCounts } from "../services/events";
import { normalizeShortCode } from "../services/shortcode";
import { countedShifts } from "../services/scoring";
import { reconfirmAtOf } from "../services/shared";

/**
 * Public shift page data (/s/[code]). Safe for logged-out viewers: only public event fields.
 * `eligibility.reason` is an ErrorCode the UI can translate (errors.*).
 */
export async function getShiftPage(
  db: PrismaClient,
  code: string,
  userId: string | null,
  now = new Date(),
) {
  const event = await db.event.findUnique({
    where: { code: normalizeShortCode(code) },
    include: {
      caterer: { select: { name: true, area: true } },
      roles: { orderBy: { sortOrder: "asc" } },
    },
  });
  if (!event) return null;
  const fill = await roleFillCounts(db, event.id);
  const user = userId
    ? await db.user.findUnique({ where: { id: userId }, include: { worker: true } })
    : null;
  const claim = userId
    ? await db.claim.findUnique({
        where: { eventId_userId: { eventId: event.id, userId } },
        select: {
          id: true,
          status: true,
          roleId: true,
          reconfirmDeadline: true,
          checkInFlagged: true,
          createdAt: true,
        },
      })
    : null;
  // Read-only: the viewer's place in the queue, so the page can say "#2 on the waitlist".
  const myClaim = claim
    ? {
        ...claim,
        waitlistPosition:
          claim.status === "WAITLISTED" ? await waitlistPositionOf(db, claim) : null,
      }
    : null;

  let reason: ErrorCode | null = null;
  let opensForEveryoneAt: Date | null = null;
  if (!userId) reason = "UNAUTHENTICATED";
  else if (myClaim) reason = "ALREADY_CLAIMED";
  else {
    try {
      assertClaimable(event, user?.worker ?? null, now);
    } catch (e) {
      if (!isAppError(e)) throw e;
      reason = e.code;
      if (e.code === "PRIORITY_WINDOW") opensForEveryoneAt = e.meta?.opensForEveryoneAt as Date;
    }
  }
  // Show the priority banner to everyone during the window, even logged-out viewers.
  const windowEnd = priorityWindowEndsAt(event);
  if (windowEnd && now < windowEnd) opensForEveryoneAt = windowEnd;

  return {
    event: {
      id: event.id,
      code: event.code,
      title: event.title,
      status: event.status,
      venueName: event.venueName,
      venueAddress: event.venueAddress,
      mapsUrl: event.mapsUrl,
      venueLat: event.venueLat,
      venueLng: event.venueLng,
      reportAt: event.reportAt,
      endAt: event.endAt,
      dressCode: event.dressCode,
      dropNote: event.dropNote,
      notes: event.notes,
      opensAt: event.opensAt,
      priorityMinScore: event.priorityMinScore,
      /** When "Still coming?" is asked (reportAt − reconfirmLeadHours). */
      reconfirmAt: reconfirmAtOf(event),
    },
    caterer: event.caterer,
    roles: event.roles.map((r) => {
      const f = fill.get(r.id);
      const filled = f?.filled ?? 0;
      return {
        id: r.id,
        name: r.name,
        headcount: r.headcount,
        payPerHead: r.payPerHead,
        filled,
        waitlisted: f?.waitlisted ?? 0,
        isFull: filled >= r.headcount,
      };
    }),
    myClaim,
    viewer: user
      ? {
          hasWorkerProfile: Boolean(user.worker),
          score: user.worker?.score ?? null,
          counted: user.worker ? countedShifts(user.worker) : 0,
        }
      : null,
    eligibility: { canClaim: reason === null, reason, opensForEveryoneAt },
  };
}

export type ShiftPageData = NonNullable<Awaited<ReturnType<typeof getShiftPage>>>;

export { AppError };
