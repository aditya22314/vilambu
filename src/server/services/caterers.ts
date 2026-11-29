import type { MemberRole } from "@/generated/prisma/enums";
import type { Ctx } from "../context";
import { AppError } from "../errors";
import { normalizeIndianPhone } from "@/lib/phone";
import { newCatererTrialEnd } from "./billing";
import { assertMember } from "./shared";
import { findOrCreateUserByPhone } from "./users";

/** Caterer signup: TRIAL for 14 days, signer becomes OWNER. */
export async function createCaterer(
  ctx: Ctx,
  input: { userId: string; name: string; area: string; district?: string },
) {
  const now = ctx.now();
  const user = await ctx.db.user.findUnique({ where: { id: input.userId } });
  if (!user || user.deletedAt) throw new AppError("UNAUTHENTICATED");
  return ctx.db.caterer.create({
    data: {
      name: input.name.trim(),
      area: input.area.trim(),
      district: input.district?.trim() || "Kannur",
      planStatus: "TRIAL",
      trialEndsAt: newCatererTrialEnd(now),
      createdAt: now,
      members: { create: { userId: user.id, role: "OWNER" } },
    },
  });
}

export async function updateCaterer(
  ctx: Ctx,
  input: {
    actorId: string;
    catererId: string;
    name?: string;
    area?: string;
    district?: string;
    upiNote?: string | null;
  },
) {
  await assertMember(ctx.db, input.actorId, input.catererId, ["OWNER"]);
  return ctx.db.caterer.update({
    where: { id: input.catererId },
    data: {
      ...(input.name ? { name: input.name } : {}),
      ...(input.area ? { area: input.area } : {}),
      ...(input.district ? { district: input.district } : {}),
      ...(input.upiNote !== undefined ? { upiNote: input.upiNote } : {}),
    },
  });
}

/** Owner adds a supervisor (or co-owner) by phone. */
export async function addMember(
  ctx: Ctx,
  input: {
    actorId: string;
    catererId: string;
    phone: string;
    name?: string | null;
    role?: MemberRole;
  },
) {
  await assertMember(ctx.db, input.actorId, input.catererId, ["OWNER"]);
  const phone = normalizeIndianPhone(input.phone);
  if (!phone) throw new AppError("INVALID_PHONE");
  const user = await findOrCreateUserByPhone(ctx.db, phone, input.name ?? null);
  const existing = await ctx.db.member.findUnique({
    where: { catererId_userId: { catererId: input.catererId, userId: user.id } },
  });
  if (existing) throw new AppError("ALREADY_MEMBER");
  return ctx.db.member.create({
    data: { catererId: input.catererId, userId: user.id, role: input.role ?? "SUPERVISOR" },
  });
}

export async function removeMember(
  ctx: Ctx,
  input: { actorId: string; catererId: string; memberId: string },
) {
  await assertMember(ctx.db, input.actorId, input.catererId, ["OWNER"]);
  const m = await ctx.db.member.findUnique({ where: { id: input.memberId } });
  if (!m || m.catererId !== input.catererId) throw new AppError("NOT_FOUND");
  if (m.role === "OWNER") {
    const owners = await ctx.db.member.count({
      where: { catererId: input.catererId, role: "OWNER" },
    });
    if (owners <= 1) throw new AppError("LAST_OWNER");
  }
  await ctx.db.member.delete({ where: { id: m.id } });
}

export async function listMemberships(db: Ctx["db"], userId: string) {
  return db.member.findMany({
    where: { userId },
    include: { caterer: true },
    orderBy: { createdAt: "asc" },
  });
}
