"use server";

import { z } from "zod";
import { id, recordPaymentSchema } from "@/lib/validators";
import { AppError } from "../errors";
import { extendTrial, recordPayment } from "../services/billing";
import type { ActionResult } from "./result";
import { runAuthed } from "./run";

/** ADMIN_PHONES only. Records a manual UPI payment → ACTIVE until periodEnd. */
export async function recordPaymentAction(
  input: z.input<typeof recordPaymentSchema>,
): Promise<ActionResult<{ paymentId: string }>> {
  return runAuthed(recordPaymentSchema, input, async ({ user, data, ctx }) => {
    if (!user.isAdmin) throw new AppError("FORBIDDEN");
    const r = await recordPayment(ctx, { actorId: user.id, ...data });
    return { paymentId: r.payment.id };
  });
}

export async function extendTrialAction(input: {
  catererId: string;
  days: number;
}): Promise<ActionResult<{ trialEndsAt: Date }>> {
  return runAuthed(
    z.object({ catererId: id, days: z.coerce.number().int().min(1).max(365) }),
    input,
    async ({ user, data, ctx }) => {
      if (!user.isAdmin) throw new AppError("FORBIDDEN");
      const c = await extendTrial(ctx, data);
      return { trialEndsAt: c.trialEndsAt };
    },
  );
}
