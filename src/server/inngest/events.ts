import { eventType, staticSchema } from "inngest";

/**
 * Inngest event catalogue. `version` = Event.scheduleVersion at send time; lifecycle runs
 * for older versions are cancelled (cancelOn) and also no-op if they wake up stale.
 */
export const eventCreated = eventType("event/created", {
  schema: staticSchema<{ eventId: string; version: number }>(),
});
export const eventUpdated = eventType("event/updated", {
  schema: staticSchema<{ eventId: string; version: number }>(),
});
export const eventCancelled = eventType("event/cancelled", {
  schema: staticSchema<{ eventId: string }>(),
});
/** A waitlisted claim was promoted after reconfirmAt and must confirm by `deadline`. */
export const claimPromoted = eventType("claim/promoted", {
  schema: staticSchema<{ claimId: string; eventId: string; deadline: string }>(),
});
/** A confirmed spot was freed or headcount grew (safety-net promotion sweep). */
export const roleSpotFreed = eventType("role/spot-freed", {
  schema: staticSchema<{ roleId: string; eventId: string }>(),
});

export type AppEvent =
  | { name: "event/created"; data: { eventId: string; version: number } }
  | { name: "event/updated"; data: { eventId: string; version: number } }
  | { name: "event/cancelled"; data: { eventId: string } }
  | { name: "claim/promoted"; data: { claimId: string; eventId: string; deadline: string } }
  | { name: "role/spot-freed"; data: { roleId: string; eventId: string } };
