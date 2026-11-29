import type { Ctx } from "../context";
import { AppError } from "../errors";
import { AREAS, config } from "../config";
import type { Db } from "./shared";
import { toLocale } from "@/lib/i18n/config";

export async function findOrCreateUserByPhone(db: Db, phone: string, name?: string | null) {
  const existing = await db.user.findUnique({ where: { phone } });
  if (existing) {
    if (!existing.name && name) {
      return db.user.update({ where: { id: existing.id }, data: { name } });
    }
    return existing;
  }
  return db.user
    .create({ data: { phone, name: name ?? null } })
    .catch(async (e: { code?: string }) => {
      if (e.code === "P2002") return db.user.findUniqueOrThrow({ where: { phone } });
      throw e;
    });
}

/** Called after phone verification. Creates the user on first login. */
export async function upsertUserOnLogin(db: Db, phone: string, locale?: string) {
  const existing = await db.user.findUnique({ where: { phone }, include: { worker: true } });
  if (existing) return existing;
  try {
    return await db.user.create({
      data: { phone, locale: toLocale(locale) },
      include: { worker: true },
    });
  } catch (e) {
    if ((e as { code?: string }).code === "P2002") {
      return db.user.findUniqueOrThrow({ where: { phone }, include: { worker: true } });
    }
    throw e;
  }
}

export interface OnboardingInput {
  userId: string;
  name: string;
  area: (typeof AREAS)[number] | string;
  adultConfirmed: boolean;
  consent: boolean;
}

/** Worker onboarding (Spec 7.8): 18+ and consent are mandatory and timestamped. */
export async function completeOnboarding(ctx: Ctx, input: OnboardingInput) {
  if (!input.adultConfirmed || !input.consent)
    throw new AppError("VALIDATION", "adult+consent required");
  const name = input.name.trim();
  if (name.length < 2) throw new AppError("VALIDATION", "name");
  const now = ctx.now();
  const user = await ctx.db.user.findUnique({
    where: { id: input.userId },
    include: { worker: true },
  });
  if (!user || user.deletedAt) throw new AppError("UNAUTHENTICATED");
  return ctx.db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { name } });
    return tx.workerProfile.upsert({
      where: { userId: user.id },
      create: { userId: user.id, area: input.area, adultConfirmedAt: now, consentAt: now },
      update: { area: input.area },
    });
  });
}

export async function updateProfile(
  ctx: Ctx,
  input: { userId: string; name?: string; area?: string },
) {
  if (input.name !== undefined) {
    await ctx.db.user.update({ where: { id: input.userId }, data: { name: input.name.trim() } });
  }
  if (input.area !== undefined) {
    await ctx.db.workerProfile.updateMany({
      where: { userId: input.userId },
      data: { area: input.area },
    });
  }
}

export async function setUserLocale(db: Db, userId: string, locale: string) {
  await db.user.update({ where: { id: userId }, data: { locale: toLocale(locale) } });
}

export function isAdminPhone(phone: string): boolean {
  return config.adminPhones.includes(phone);
}
