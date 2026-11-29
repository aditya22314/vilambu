"use server";

import { z } from "zod";
import { clearSessionCookie } from "../auth/session";
import { AppError } from "../errors";
import { checkInSchema, id, onboardingSchema } from "@/lib/validators";
import { AREAS } from "@/lib/constants";
import { deleteAccount } from "../services/account";
import { cancelClaim, claimShift, respondReconfirm, type ClaimResult } from "../services/claims";
import { checkIn, type CheckInResult } from "../services/checkin";
import { completeOnboarding, updateProfile } from "../services/users";
import type { ActionResult } from "./result";
import { runAuthed } from "./run";
import { RATE_RULES } from "../services/rate-limit";

/** Worker onboarding. Input: { name, area, adultConfirmed: true, consent: true } */
export async function completeOnboardingAction(
  input: z.input<typeof onboardingSchema>,
): Promise<ActionResult<null>> {
  return runAuthed(
    onboardingSchema,
    input,
    async ({ user, data, ctx }) => {
      await completeOnboarding(ctx, { userId: user.id, ...data });
      return null;
    },
    { rateLimit: RATE_RULES.profile },
  );
}

const profileSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  area: z.enum(AREAS).optional(),
});
export async function updateProfileAction(
  input: z.input<typeof profileSchema>,
): Promise<ActionResult<null>> {
  return runAuthed(
    profileSchema,
    input,
    async ({ user, data, ctx }) => {
      await updateProfile(ctx, { userId: user.id, ...data });
      return null;
    },
    { rateLimit: RATE_RULES.profile },
  );
}

/** "I'm in". Errors: NEEDS_ONBOARDING, PRIORITY_WINDOW (meta.opensForEveryoneAt), ALREADY_CLAIMED, EVENT_* */
export async function claimShiftAction(input: {
  roleId: string;
}): Promise<ActionResult<ClaimResult>> {
  return runAuthed(
    z.object({ roleId: id }),
    input,
    async ({ user, data, ctx }) => {
      if (!user.worker) throw new AppError("NEEDS_ONBOARDING");
      return claimShift(ctx, { userId: user.id, roleId: data.roleId });
    },
    { rateLimit: RATE_RULES.claim },
  );
}

export async function cancelClaimAction(input: {
  claimId: string;
}): Promise<ActionResult<{ lateDrop: boolean }>> {
  return runAuthed(
    z.object({ claimId: id }),
    input,
    async ({ user, data, ctx }) => {
      const r = await cancelClaim(ctx, { userId: user.id, claimId: data.claimId });
      return { lateDrop: r.lateDrop };
    },
    { rateLimit: RATE_RULES.claimChange },
  );
}

/** Reconfirmation answer: coming=true → RECONFIRMED; false → CANCELLED (late drop). */
export async function reconfirmAction(input: {
  claimId: string;
  coming: boolean;
}): Promise<ActionResult<{ status: string }>> {
  return runAuthed(
    z.object({ claimId: id, coming: z.boolean() }),
    input,
    async ({ user, data, ctx }) => {
      const r = await respondReconfirm(ctx, { userId: user.id, ...data });
      return { status: r.status };
    },
    { rateLimit: RATE_RULES.claimChange },
  );
}

/** "I've arrived". Pass lat/lng from navigator.geolocation, or null if denied (→ flagged). */
export async function checkInAction(
  input: z.input<typeof checkInSchema>,
): Promise<ActionResult<CheckInResult>> {
  return runAuthed(
    checkInSchema,
    input,
    async ({ user, data, ctx }) =>
      checkIn(ctx, {
        userId: user.id,
        claimId: data.claimId,
        lat: data.lat ?? null,
        lng: data.lng ?? null,
      }),
    { rateLimit: RATE_RULES.checkIn },
  );
}

/** Delete my account (anonymise) and log out. Errors: SOLE_OWNER. */
export async function deleteAccountAction(): Promise<ActionResult<null>> {
  return runAuthed(z.object({}).optional(), undefined, async ({ user, ctx }) => {
    await deleteAccount(ctx, { userId: user.id });
    await clearSessionCookie();
    return null;
  });
}
