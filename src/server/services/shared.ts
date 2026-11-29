import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import type { ClaimStatus, MemberRole } from "@/generated/prisma/enums";
import { AppError } from "../errors";
import { addHours } from "@/lib/time";

export type Tx = Prisma.TransactionClient;
export type Db = PrismaClient | Tx;

/** Statuses that occupy a headcount slot. */
export const ACTIVE_STATUSES: ClaimStatus[] = ["CONFIRMED", "RECONFIRMED", "CHECKED_IN"];
/** Statuses a worker still "holds" before the event (can cancel). */
export const HOLDING_STATUSES: ClaimStatus[] = ["CONFIRMED", "RECONFIRMED", "WAITLISTED"];
export const CONFIRMED_LIKE: ClaimStatus[] = ["CONFIRMED", "RECONFIRMED"];

export const TX_OPTIONS = { maxWait: 15_000, timeout: 20_000 } as const;

/** Row-lock a role for the rest of the transaction (Spec 7.1). */
export async function lockRole(tx: Tx, roleId: string): Promise<void> {
  const rows = await tx.$queryRaw<
    { id: string }[]
  >`SELECT id FROM "Role" WHERE id = ${roleId} FOR UPDATE`;
  if (rows.length === 0) throw new AppError("NOT_FOUND", "role not found");
}

export async function countActive(tx: Db, roleId: string): Promise<number> {
  return tx.claim.count({ where: { roleId, status: { in: ACTIVE_STATUSES } } });
}

export function reconfirmAtOf(e: { reportAt: Date; reconfirmLeadHours: number }): Date {
  return addHours(e.reportAt, -e.reconfirmLeadHours);
}

/** Ensures the user is a member of the caterer with one of `roles`. */
export async function assertMember(
  db: Db,
  userId: string,
  catererId: string,
  roles: readonly MemberRole[] = ["OWNER", "SUPERVISOR"],
) {
  const m = await db.member.findUnique({ where: { catererId_userId: { catererId, userId } } });
  if (!m || !roles.includes(m.role)) throw new AppError("FORBIDDEN");
  return m;
}

/** Loads an event and checks the actor is a member of its caterer. */
export async function assertEventAccess(
  db: Db,
  userId: string,
  eventId: string,
  roles: readonly MemberRole[] = ["OWNER", "SUPERVISOR"],
) {
  const event = await db.event.findUnique({ where: { id: eventId } });
  if (!event) throw new AppError("NOT_FOUND");
  await assertMember(db, userId, event.catererId, roles);
  return event;
}

export function isUniqueViolation(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { code?: string }).code === "P2002";
}

export const claimUrl = (claimId: string) => `/me/claims/${claimId}`;
