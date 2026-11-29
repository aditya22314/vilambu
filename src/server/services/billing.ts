import type { Caterer } from "@/generated/prisma/client";
import type { PlanStatus, PlanTier } from "@/generated/prisma/enums";
import type { Ctx } from "../context";
import { AppError } from "../errors";
import { RULES, config } from "../config";
import { addDays, maxDate } from "@/lib/time";
import type { Db } from "./shared";

/* ----------------------------- plan state (7.7) ---------------------------- */

export interface PlanState {
  status: PlanStatus;
  canCreateEvents: boolean;
  trialEndsAt: Date;
  paidUntil: Date | null;
  /** Days left in the current trial/paid period (0 when expired). */
  daysLeft: number;
}

/**
 * Effective plan state computed from dates (doesn't depend on the daily cron having run).
 * ACTIVE while paidUntil > now; else TRIAL while trialEndsAt > now; else EXPIRED.
 */
export function planState(c: Pick<Caterer, "trialEndsAt" | "paidUntil">, now: Date): PlanState {
  let status: PlanStatus;
  let end: Date;
  if (c.paidUntil && c.paidUntil > now) {
    status = "ACTIVE";
    end = c.paidUntil;
  } else if (c.trialEndsAt > now) {
    status = "TRIAL";
    end = c.trialEndsAt;
  } else {
    status = "EXPIRED";
    end = now;
  }
  return {
    status,
    canCreateEvents: status !== "EXPIRED",
    trialEndsAt: c.trialEndsAt,
    paidUntil: c.paidUntil,
    daysLeft: Math.max(0, Math.ceil((end.getTime() - now.getTime()) / 86_400_000)),
  };
}

export async function assertCanCreateEvent(db: Db, catererId: string, now: Date) {
  const c = await db.caterer.findUnique({ where: { id: catererId } });
  if (!c) throw new AppError("NOT_FOUND");
  if (!planState(c, now).canCreateEvents) throw new AppError("PLAN_EXPIRED");
}

/* ------------------------------ admin actions ------------------------------ */

/** Admin records a manual UPI payment → ACTIVE, paidUntil = periodEnd. */
export async function recordPayment(
  ctx: Ctx,
  input: {
    actorId: string;
    catererId: string;
    amount: number;
    reference?: string | null;
    periodStart?: Date;
    periodEnd: Date;
    planTier?: PlanTier;
  },
) {
  const now = ctx.now();
  if (!Number.isInteger(input.amount) || input.amount <= 0)
    throw new AppError("VALIDATION", "amount");
  const caterer = await ctx.db.caterer.findUnique({ where: { id: input.catererId } });
  if (!caterer) throw new AppError("NOT_FOUND");
  const periodStart = input.periodStart ?? maxDate(now, caterer.paidUntil ?? now);
  if (input.periodEnd <= periodStart) throw new AppError("VALIDATION", "periodEnd");
  return ctx.db.$transaction(async (tx) => {
    const payment = await tx.payment.create({
      data: {
        catererId: caterer.id,
        amount: input.amount,
        method: manualUpiProvider.method,
        reference: input.reference ?? null,
        periodStart,
        periodEnd: input.periodEnd,
        recordedById: input.actorId,
        recordedAt: now,
      },
    });
    const updated = await tx.caterer.update({
      where: { id: caterer.id },
      data: {
        planStatus: input.periodEnd > now ? "ACTIVE" : caterer.planStatus,
        paidUntil: input.periodEnd,
        ...(input.planTier ? { planTier: input.planTier } : {}),
      },
    });
    return { payment, caterer: updated };
  });
}

export async function extendTrial(ctx: Ctx, input: { catererId: string; days: number }) {
  const now = ctx.now();
  if (!Number.isInteger(input.days) || input.days < 1 || input.days > 365) {
    throw new AppError("VALIDATION", "days");
  }
  const c = await ctx.db.caterer.findUnique({ where: { id: input.catererId } });
  if (!c) throw new AppError("NOT_FOUND");
  const trialEndsAt = addDays(maxDate(now, c.trialEndsAt), input.days);
  return ctx.db.caterer.update({
    where: { id: c.id },
    data: { trialEndsAt, planStatus: c.paidUntil && c.paidUntil > now ? "ACTIVE" : "TRIAL" },
  });
}

/** Daily cron: flip TRIAL/ACTIVE to EXPIRED when their period has passed. Idempotent. */
export async function runDailyExpiry(ctx: Ctx) {
  const now = ctx.now();
  const trial = await ctx.db.caterer.updateMany({
    where: {
      planStatus: "TRIAL",
      trialEndsAt: { lte: now },
      OR: [{ paidUntil: null }, { paidUntil: { lte: now } }],
    },
    data: { planStatus: "EXPIRED" },
  });
  const paid = await ctx.db.caterer.updateMany({
    where: {
      planStatus: "ACTIVE",
      OR: [{ paidUntil: null }, { paidUntil: { lte: now } }],
      trialEndsAt: { lte: now },
    },
    data: { planStatus: "EXPIRED" },
  });
  // Paid period over but still inside the trial → back to TRIAL.
  await ctx.db.caterer.updateMany({
    where: { planStatus: "ACTIVE", paidUntil: { lte: now }, trialEndsAt: { gt: now } },
    data: { planStatus: "TRIAL" },
  });
  return { expired: trial.count + paid.count };
}

export function newCatererTrialEnd(now: Date) {
  return addDays(now, RULES.TRIAL_DAYS);
}

/* -------------------------- payments / UPI (Section 9) --------------------- */

export interface PaymentIntent {
  amount: number;
  /** upi://pay?... deep link (opens GPay/PhonePe on mobile) */
  upiUrl: string;
  /** Same string for a QR code. */
  qrPayload: string;
}

export interface PaymentProvider {
  readonly method: string;
  createIntent(input: { catererId: string; amount: number }): PaymentIntent;
}

/**
 * upi://pay?pa={UPI_ID}&pn=Vilambu&am={amount}&cu=INR&tn=Vilambu%20{catererId}
 */
export function buildUpiLink(input: {
  upiId: string;
  amount: number;
  catererId: string;
  payeeName?: string;
}) {
  const params = [
    `pa=${encodeURIComponent(input.upiId)}`,
    `pn=${encodeURIComponent(input.payeeName ?? "Vilambu")}`,
    `am=${encodeURIComponent(String(input.amount))}`,
    `cu=INR`,
    `tn=${encodeURIComponent(`Vilambu ${input.catererId}`)}`,
  ];
  return `upi://pay?${params.join("&")}`;
}

export const manualUpiProvider: PaymentProvider = {
  method: "UPI_MANUAL",
  createIntent({ catererId, amount }) {
    const upiUrl = buildUpiLink({ upiId: config.upiId, amount, catererId });
    return { amount, upiUrl, qrPayload: upiUrl };
  },
};

export function priceFor(tier: PlanTier): number {
  return config.prices[tier];
}
