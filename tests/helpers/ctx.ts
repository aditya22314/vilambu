import type { Ctx } from "@/server/context";
import type { AppEvent } from "@/server/inngest/events";
import type { Notice } from "@/server/services/notify";
import { testDb } from "./db";

/** Test context: mocked clock + captured notices and Inngest events. */
export function makeCtx(start: Date) {
  let current = new Date(start);
  const notices: Notice[] = [];
  const events: AppEvent[] = [];
  const ctx: Ctx = {
    db: testDb(),
    now: () => new Date(current),
    notify: async (n) => {
      notices.push(...n);
    },
    emit: async (e) => {
      events.push(...e);
    },
  };
  return {
    ctx,
    notices,
    events,
    clock: {
      now: () => new Date(current),
      set: (d: Date) => {
        current = new Date(d);
      },
      advance: (ms: number) => {
        current = new Date(current.getTime() + ms);
      },
    },
  };
}
