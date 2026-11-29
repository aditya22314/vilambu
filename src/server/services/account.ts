import { randomBytes } from "node:crypto";
import type { Ctx } from "../context";
import { AppError } from "../errors";
import { promoteWaitlistTx, promotionEvents, promotionNotices, type Promotion } from "./claims";
import { CONFIRMED_LIKE, HOLDING_STATUSES, TX_OPTIONS, lockRole } from "./shared";

/**
 * Placeholder for a deleted user's phone. Random, not a hash: a hash of a 10-digit mobile
 * number can be brute-forced back to the number in minutes.
 */
export function anonymisedPhone(): string {
  return `deleted:${randomBytes(16).toString("hex")}`;
}

/**
 * Delete my account (Spec 7.8): anonymise user (phone hashed, name removed), cancel future claims
 * (promoting waitlists, no late-drop penalty), delete push subscriptions, memberships and worker
 * profile. Past claims stay (anonymised) for caterers' attendance records.
 * Refuses with SOLE_OWNER if the user is the only owner of a caterer.
 */
export async function deleteAccount(ctx: Ctx, input: { userId: string }) {
  const now = ctx.now();
  const user = await ctx.db.user.findUnique({ where: { id: input.userId } });
  if (!user || user.deletedAt) throw new AppError("NOT_FOUND");

  const ownerships = await ctx.db.member.findMany({ where: { userId: user.id, role: "OWNER" } });
  for (const o of ownerships) {
    const owners = await ctx.db.member.count({ where: { catererId: o.catererId, role: "OWNER" } });
    if (owners <= 1) throw new AppError("SOLE_OWNER", undefined, { catererId: o.catererId });
  }

  const future = await ctx.db.claim.findMany({
    where: { userId: user.id, status: { in: HOLDING_STATUSES }, event: { reportAt: { gt: now } } },
    include: { event: true },
  });
  const promos: { promos: Promotion[]; event: (typeof future)[number]["event"] }[] = [];
  for (const c of future) {
    const p = await ctx.db.$transaction(async (tx) => {
      await lockRole(tx, c.roleId);
      const fresh = await tx.claim.findUniqueOrThrow({ where: { id: c.id } });
      if (!HOLDING_STATUSES.includes(fresh.status)) return [];
      await tx.claim.update({
        where: { id: c.id },
        data: { status: "CANCELLED", cancelledAt: now, reconfirmDeadline: null },
      });
      return CONFIRMED_LIKE.includes(fresh.status) ? promoteWaitlistTx(tx, c.roleId, now) : [];
    }, TX_OPTIONS);
    promos.push({ promos: p, event: c.event });
  }

  await ctx.db.$transaction([
    ctx.db.pushSubscription.deleteMany({ where: { userId: user.id } }),
    ctx.db.notificationLog.deleteMany({ where: { userId: user.id } }),
    ctx.db.member.deleteMany({ where: { userId: user.id } }),
    ctx.db.workerProfile.deleteMany({ where: { userId: user.id } }),
    // Past claims stay for the caterer's attendance records, without the GPS fix.
    ctx.db.claim.updateMany({
      where: { userId: user.id },
      data: { checkInLat: null, checkInLng: null },
    }),
    ctx.db.user.update({
      where: { id: user.id },
      data: {
        phone: anonymisedPhone(),
        name: null,
        deletedAt: now,
        sessionVersion: { increment: 1 },
      },
    }),
  ]);

  for (const { promos: p, event } of promos) {
    if (!p.length) continue;
    await ctx.notify(promotionNotices(event, p));
    await ctx.emit(promotionEvents(p));
  }
  return { cancelledClaims: future.length };
}
