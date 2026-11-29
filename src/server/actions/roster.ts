"use server";

import { z } from "zod";
import type { ClaimStatus } from "@/generated/prisma/enums";
import { addWorkerSchema, id } from "@/lib/validators";
import { markAttendance, reviewFlaggedCheckIn } from "../services/checkin";
import { addWorkerByPhone, removeFromRoster } from "../services/roster";
import type { ActionResult } from "./result";
import { runAuthed } from "./run";
import { RATE_RULES } from "../services/rate-limit";

/** Add a person to a role by phone. Errors: ROLE_FULL (retry with overCapacity: true), ALREADY_CLAIMED. */
export async function addWorkerAction(
  input: z.input<typeof addWorkerSchema>,
): Promise<ActionResult<{ claimId: string; status: ClaimStatus }>> {
  return runAuthed(
    addWorkerSchema,
    input,
    async ({ user, data, ctx }) => addWorkerByPhone(ctx, { actorId: user.id, ...data }),
    { rateLimit: RATE_RULES.addWorker },
  );
}

export async function removeFromRosterAction(input: {
  claimId: string;
}): Promise<ActionResult<null>> {
  return runAuthed(z.object({ claimId: id }), input, async ({ user, data, ctx }) => {
    await removeFromRoster(ctx, { actorId: user.id, claimId: data.claimId });
    return null;
  });
}

/** Mark attended (CHECKED_IN) or no-show; corrections allowed until endAt + 48h. */
export async function markAttendanceAction(input: {
  claimId: string;
  attended: boolean;
}): Promise<ActionResult<{ status: ClaimStatus }>> {
  return runAuthed(
    z.object({ claimId: id, attended: z.boolean() }),
    input,
    async ({ user, data, ctx }) => markAttendance(ctx, { actorId: user.id, ...data }),
  );
}

/** Approve (keep CHECKED_IN) or reject (→ NO_SHOW) a flagged check-in. */
export async function reviewCheckInAction(input: {
  claimId: string;
  approve: boolean;
}): Promise<ActionResult<{ status: ClaimStatus }>> {
  return runAuthed(
    z.object({ claimId: id, approve: z.boolean() }),
    input,
    async ({ user, data, ctx }) => reviewFlaggedCheckIn(ctx, { actorId: user.id, ...data }),
  );
}
