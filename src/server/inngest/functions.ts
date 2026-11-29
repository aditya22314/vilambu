import "server-only";
import { appCtx } from "../app-context";
import { inngest } from "./client";
import { claimPromoted, eventCancelled, eventCreated, eventUpdated, roleSpotFreed } from "./events";
import {
  dailyBillingExpiryHandler,
  eventLifecycleHandler,
  lifecycleSweepHandler,
  promoteWaitlistHandler,
  promotionDeadlineHandler,
  type StepLike,
} from "./handlers";

interface InngestStep {
  run: (id: string, fn: () => Promise<unknown>) => Promise<unknown>;
  sleepUntil: (id: string, time: Date | string) => Promise<unknown>;
}
/** Handlers only return JSON-safe values, so Inngest's Jsonify<T> === T for them. */
function s(step: InngestStep): StepLike {
  return {
    run: (id, fn) => step.run(id, fn) as Promise<never>,
    sleepUntil: (id, time) => step.sleepUntil(id, time),
  };
}

/**
 * event.scheduleLifecycle: sleepUntil reconfirmAt → send reconfirm → sleepUntil deadline →
 * release + promote → sleepUntil endAt+2h → complete + no-shows + scores.
 * A newer `event/updated` (higher version) or `event/cancelled` cancels the run; the update
 * itself starts a fresh run.
 */
export const eventLifecycle = inngest.createFunction(
  {
    id: "event-schedule-lifecycle",
    triggers: [eventCreated, eventUpdated],
    cancelOn: [
      {
        event: eventUpdated,
        if: "async.data.eventId == event.data.eventId && async.data.version > event.data.version",
      },
      { event: eventCancelled, if: "async.data.eventId == event.data.eventId" },
    ],
  },
  async ({ event, step }) => eventLifecycleHandler({ event, step: s(step) }, appCtx()),
);

export const promotionDeadline = inngest.createFunction(
  {
    id: "claim-promotion-deadline",
    triggers: [claimPromoted],
    cancelOn: [{ event: eventCancelled, if: "async.data.eventId == event.data.eventId" }],
  },
  async ({ event, step }) => promotionDeadlineHandler({ event, step: s(step) }, appCtx()),
);

export const promoteWaitlistFn = inngest.createFunction(
  {
    id: "claim-promote-waitlist",
    triggers: [roleSpotFreed],
    concurrency: { key: "event.data.roleId", limit: 1 },
  },
  async ({ event, step }) => promoteWaitlistHandler({ event, step: s(step) }, appCtx()),
);

export const dailyBillingExpiry = inngest.createFunction(
  { id: "billing-daily-expiry", triggers: [{ cron: "TZ=Asia/Kolkata 5 0 * * *" }] },
  async ({ step }) => dailyBillingExpiryHandler({ step: s(step) }, appCtx()),
);

export const lifecycleSweep = inngest.createFunction(
  { id: "lifecycle-sweep", triggers: [{ cron: "*/15 * * * *" }], concurrency: { limit: 1 } },
  async ({ step }) => lifecycleSweepHandler({ step: s(step) }, appCtx()),
);

export const functions = [
  eventLifecycle,
  promotionDeadline,
  promoteWaitlistFn,
  dailyBillingExpiry,
  lifecycleSweep,
];
