"use server";

import { z } from "zod";
import { addMemberSchema, catererProfileSchema, catererSignupSchema, id } from "@/lib/validators";
import type { EventFormValues } from "@/lib/validators/event";
import { addMember, createCaterer, removeMember, updateCaterer } from "../services/caterers";
import { cancelEvent, createEvent, setEventClaimsOpen, updateEvent } from "../services/events";
import type { ActionResult } from "./result";
import { AppError, runAuthed } from "./run";
import { resolveMapsLink, type ResolvedMapsLink } from "../services/maps";
import { RATE_RULES } from "../services/rate-limit";

/** Caterer signup → { catererId }. Starts the 14-day trial; caller becomes OWNER. */
export async function createCatererAction(
  input: z.input<typeof catererSignupSchema>,
): Promise<ActionResult<{ catererId: string }>> {
  return runAuthed(
    catererSignupSchema,
    input,
    async ({ user, data, ctx }) => {
      const c = await createCaterer(ctx, { userId: user.id, ...data });
      return { catererId: c.id };
    },
    { rateLimit: RATE_RULES.createCaterer },
  );
}

export async function updateCatererAction(
  input: z.input<typeof catererProfileSchema>,
): Promise<ActionResult<null>> {
  return runAuthed(catererProfileSchema, input, async ({ user, data, ctx }) => {
    await updateCaterer(ctx, { actorId: user.id, ...data });
    return null;
  });
}

/** OWNER only. Adds a SUPERVISOR by phone (creates the user if new). */
export async function addMemberAction(
  input: z.input<typeof addMemberSchema>,
): Promise<ActionResult<{ memberId: string }>> {
  return runAuthed(
    addMemberSchema,
    input,
    async ({ user, data, ctx }) => {
      const m = await addMember(ctx, { actorId: user.id, ...data });
      return { memberId: m.id };
    },
    { rateLimit: RATE_RULES.addMember },
  );
}

export async function removeMemberAction(input: {
  catererId: string;
  memberId: string;
}): Promise<ActionResult<null>> {
  return runAuthed(
    z.object({ catererId: id, memberId: id }),
    input,
    async ({ user, data, ctx }) => {
      await removeMember(ctx, { actorId: user.id, ...data });
      return null;
    },
  );
}

/**
 * OWNER only. `data` matches eventInputSchema (dates: ISO string, Date, or IST datetime-local).
 * Errors: PLAN_EXPIRED, VALIDATION (fieldErrors).
 */
export async function createEventAction(input: {
  catererId: string;
  data: EventFormValues;
}): Promise<ActionResult<{ eventId: string; code: string }>> {
  return runAuthed(
    z.object({ catererId: id, data: z.unknown() }),
    input,
    async ({ user, data, ctx }) => {
      const e = await createEvent(ctx, {
        actorId: user.id,
        catererId: data.catererId,
        data: data.data,
      });
      return { eventId: e.id, code: e.code };
    },
    { rateLimit: RATE_RULES.createEvent },
  );
}

/** OWNER only. Roles with `id` are updated, without are created, missing are deleted. */
export async function updateEventAction(input: {
  eventId: string;
  data: EventFormValues;
}): Promise<ActionResult<{ eventId: string; version: number }>> {
  return runAuthed(
    z.object({ eventId: id, data: z.unknown() }),
    input,
    async ({ user, data, ctx }) => {
      const e = await updateEvent(ctx, {
        actorId: user.id,
        eventId: data.eventId,
        data: data.data,
      });
      return { eventId: e.id, version: e.scheduleVersion };
    },
  );
}

export async function cancelEventAction(input: {
  eventId: string;
}): Promise<ActionResult<{ cancelled: number }>> {
  return runAuthed(z.object({ eventId: id }), input, async ({ user, data, ctx }) =>
    cancelEvent(ctx, { actorId: user.id, eventId: data.eventId }),
  );
}

/** Pause / resume new claims (OWNER or SUPERVISOR). */
export async function setEventClaimsOpenAction(input: {
  eventId: string;
  open: boolean;
}): Promise<ActionResult<null>> {
  return runAuthed(
    z.object({ eventId: id, open: z.boolean() }),
    input,
    async ({ user, data, ctx }) => {
      await setEventClaimsOpen(ctx, { actorId: user.id, ...data });
      return null;
    },
  );
}

/**
 * Looks up a maps.app.goo.gl share link so the event form can drop the pin. Caterer members
 * only; Google hosts only (see services/maps.ts). `null` = couldn't read it, set the pin by hand.
 */
export async function resolveMapsLinkAction(input: {
  url: string;
}): Promise<ActionResult<ResolvedMapsLink | null>> {
  return runAuthed(
    z.object({ url: z.string().trim().url().max(500) }),
    input,
    async ({ user, data }) => {
      if (user.memberships.length === 0) throw new AppError("FORBIDDEN");
      return resolveMapsLink(data.url);
    },
    { refresh: false, rateLimit: RATE_RULES.mapsResolve },
  );
}
