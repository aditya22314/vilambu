import "server-only";
import { prisma } from "./db";
import type { Ctx } from "./context";
import { sendAppEvents } from "./inngest/client";
import { getNotificationProvider, sendNotice } from "./services/notify";
import { logError } from "./log";

/** Production context: real clock, real DB, configured push provider, Inngest. */
export function appCtx(): Ctx {
  return {
    db: prisma,
    now: () => new Date(),
    notify: async (notices) => {
      const provider = getNotificationProvider();
      for (const n of notices) {
        try {
          await sendNotice(prisma, provider, n);
        } catch (e) {
          logError("[notify] failed", e);
        }
      }
    },
    emit: async (events) => {
      await sendAppEvents(events);
    },
  };
}
