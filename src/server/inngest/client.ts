import { Inngest } from "inngest";
import type { AppEvent } from "./events";

/**
 * Inngest client. Local: run `npx inngest-cli@latest dev` and set INNGEST_DEV=1.
 * Production: INNGEST_EVENT_KEY + INNGEST_SIGNING_KEY.
 */
/**
 * Dev mode turns off request signing on /api/inngest, so it is never honoured on a Vercel
 * production deployment even if INNGEST_DEV is set there by mistake.
 */
export function inngestDevMode(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.VERCEL_ENV === "production") return false;
  return env.INNGEST_DEV === "1" || env.INNGEST_DEV === "true";
}

export const inngest = new Inngest({
  id: "vilambu",
  isDev: inngestDevMode(),
  checkpointing: { maxRuntime: "40s" },
});

/**
 * Fire-and-forget send that never breaks the caller. No-ops when INNGEST_DISABLED=true or
 * under tests. Returns whether the send was attempted successfully.
 */
export async function sendAppEvents(events: AppEvent[]): Promise<boolean> {
  if (!events.length) return true;
  if (process.env.INNGEST_DISABLED === "true" || process.env.NODE_ENV === "test") return false;
  try {
    // Deterministic ids → Inngest de-duplicates repeated sends (24 h window).
    await inngest.send(events.map((e) => ({ ...e, id: eventIdFor(e) })));
    return true;
  } catch (e) {
    console.warn("[inngest] send failed (is the dev server running?)", (e as Error).message);
    return false;
  }
}

function eventIdFor(e: AppEvent): string {
  switch (e.name) {
    case "event/created":
    case "event/updated":
      return `${e.name}:${e.data.eventId}:v${e.data.version}`;
    case "event/cancelled":
      return `${e.name}:${e.data.eventId}`;
    case "claim/promoted":
      return `${e.name}:${e.data.claimId}:${e.data.deadline}`;
    case "role/spot-freed":
      return `${e.name}:${e.data.roleId}:${Date.now()}`;
  }
}
