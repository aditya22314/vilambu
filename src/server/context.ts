import type { PrismaClient } from "@/generated/prisma/client";
import type { AppEvent } from "./inngest/events";
import type { Notice } from "./services/notify";

/**
 * Everything a service needs from the outside world. Injected so tests can
 * mock time, capture notifications and capture background events.
 */
export interface Ctx {
  db: PrismaClient;
  now: () => Date;
  /** Deliver notices (after the DB transaction committed). Must not throw. */
  notify: (notices: Notice[]) => Promise<void>;
  /** Emit background events (Inngest). Must not throw. */
  emit: (events: AppEvent[]) => Promise<void>;
}
