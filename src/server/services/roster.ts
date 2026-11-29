import type { ClaimStatus } from "@/generated/prisma/enums";
import type { Ctx } from "../context";
import { AppError } from "../errors";
import { RULES } from "../config";
import { normalizeIndianPhone } from "@/lib/phone";
import { promoteWaitlistTx, promotionEvents, promotionNotices } from "./claims";
import {
  ACTIVE_STATUSES,
  CONFIRMED_LIKE,
  HOLDING_STATUSES,
  TX_OPTIONS,
  assertEventAccess,
  countActive,
  lockRole,
  reconfirmAtOf,
} from "./shared";
import { findOrCreateUserByPhone } from "./users";
import { checkInWindow, markAttendance } from "./checkin";

/**
 * Supervisor adds someone by phone (e.g. a regular who called them). Creates the user if
 * needed (no worker profile required). Re-activates a previously cancelled/released claim.
 * Fails with ROLE_FULL unless `overCapacity` is true.
 */
export async function addWorkerByPhone(
  ctx: Ctx,
  input: {
    actorId: string;
    eventId: string;
    roleId: string;
    phone: string;
    name?: string | null;
    overCapacity?: boolean;
    /** Walk-in standing in front of the supervisor: add and mark arrived in one go. */
    arrived?: boolean;
  },
): Promise<{ claimId: string; status: ClaimStatus }> {
  const now = ctx.now();
  const event = await assertEventAccess(ctx.db, input.actorId, input.eventId, RULES.ROSTER_ROLES);
  if (event.status === "CANCELLED" || event.status === "COMPLETED")
    throw new AppError("EVENT_LOCKED");
  if (now > event.endAt) throw new AppError("EVENT_FINISHED");
  const role = await ctx.db.role.findUnique({ where: { id: input.roleId } });
  if (!role || role.eventId !== event.id) throw new AppError("NOT_FOUND");
  const phone = normalizeIndianPhone(input.phone);
  if (!phone) throw new AppError("INVALID_PHONE");
  if (input.arrived) {
    const w = checkInWindow(event);
    if (now < w.opensAt) throw new AppError("CHECKIN_TOO_EARLY", undefined, { opensAt: w.opensAt });
  }
  const user = await findOrCreateUserByPhone(ctx.db, phone, input.name ?? null);
  if (input.arrived && user.id === input.actorId) {
    throw new AppError("FORBIDDEN", "self-marking"); // see markAttendance
  }

  const added = await ctx.db.$transaction(async (tx) => {
    await lockRole(tx, role.id);
    const existing = await tx.claim.findUnique({
      where: { eventId_userId: { eventId: event.id, userId: user.id } },
    });
    if (existing && [...ACTIVE_STATUSES, "WAITLISTED", "NO_SHOW"].includes(existing.status)) {
      throw new AppError("ALREADY_CLAIMED", undefined, { claimId: existing.id });
    }
    const active = await countActive(tx, role.id);
    if (active >= role.headcount && !input.overCapacity) throw new AppError("ROLE_FULL");
    const status: ClaimStatus = now >= reconfirmAtOf(event) ? "RECONFIRMED" : "CONFIRMED";
    const data = {
      roleId: role.id,
      status,
      confirmedAt: now,
      reconfirmedAt: status === "RECONFIRMED" ? now : null,
      reconfirmDeadline: null,
      cancelledAt: null,
      releasedAt: null,
      lateDrop: false,
      addedManually: true,
      markedById: input.actorId,
    };
    const claim = existing
      ? await tx.claim.update({ where: { id: existing.id }, data })
      : await tx.claim.create({
          data: { ...data, eventId: event.id, userId: user.id, createdAt: now },
        });
    return { claimId: claim.id, status };
  }, TX_OPTIONS);
  if (!input.arrived) return added;
  return {
    claimId: added.claimId,
    status: (
      await markAttendance(ctx, { actorId: input.actorId, claimId: added.claimId, attended: true })
    ).status,
  };
}

/** Supervisor removes someone from the roster (no late-drop penalty). Promotes the waitlist. */
export async function removeFromRoster(ctx: Ctx, input: { actorId: string; claimId: string }) {
  const now = ctx.now();
  const claim = await ctx.db.claim.findUnique({ where: { id: input.claimId } });
  if (!claim) throw new AppError("NOT_FOUND");
  const event = await assertEventAccess(ctx.db, input.actorId, claim.eventId, RULES.ROSTER_ROLES);
  if (event.status === "CANCELLED" || event.status === "COMPLETED")
    throw new AppError("EVENT_LOCKED");
  const promoted = await ctx.db.$transaction(async (tx) => {
    await lockRole(tx, claim.roleId);
    const c = await tx.claim.findUniqueOrThrow({ where: { id: claim.id } });
    if (!HOLDING_STATUSES.includes(c.status) && c.status !== "CHECKED_IN") {
      throw new AppError("INVALID_STATUS");
    }
    await tx.claim.update({
      where: { id: c.id },
      data: {
        status: "CANCELLED",
        cancelledAt: now,
        reconfirmDeadline: null,
        markedById: input.actorId,
      },
    });
    return [...CONFIRMED_LIKE, "CHECKED_IN"].includes(c.status)
      ? promoteWaitlistTx(tx, c.roleId, now)
      : [];
  }, TX_OPTIONS);
  if (promoted.length) {
    await ctx.notify(promotionNotices(event, promoted));
    await ctx.emit(promotionEvents(promoted));
  }
  return { promoted };
}
