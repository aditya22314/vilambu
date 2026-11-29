import { z } from "zod";
import { AREAS } from "@/lib/constants";
import { id, phoneSchema } from "./common";

export * from "./common";
export * from "./event";

export const onboardingSchema = z.object({
  name: z.string().trim().min(2).max(60),
  area: z.enum(AREAS),
  adultConfirmed: z.literal(true),
  consent: z.literal(true),
});
export type OnboardingValues = z.input<typeof onboardingSchema>;

export const catererSignupSchema = z.object({
  name: z.string().trim().min(2).max(80),
  area: z.string().trim().min(2).max(60),
  district: z.string().trim().min(2).max(40).default("Kannur"),
});

export const catererProfileSchema = z.object({
  catererId: id,
  name: z.string().trim().min(2).max(80).optional(),
  area: z.string().trim().min(2).max(60).optional(),
  district: z.string().trim().min(2).max(40).optional(),
  upiNote: z.string().trim().max(200).optional().nullable(),
});

export const addMemberSchema = z.object({
  catererId: id,
  phone: phoneSchema,
  name: z.string().trim().max(60).optional().nullable(),
});

export const addWorkerSchema = z.object({
  eventId: id,
  roleId: id,
  phone: phoneSchema,
  name: z.string().trim().max(60).optional().nullable(),
  overCapacity: z.boolean().optional(),
  /** Walk-in at the venue: also mark them arrived (check-in window must be open). */
  arrived: z.boolean().optional(),
});

export const checkInSchema = z.object({
  claimId: id,
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  accuracyM: z.number().min(0).optional().nullable(),
});

export const recordPaymentSchema = z.object({
  catererId: id,
  amount: z.coerce.number().int().min(1).max(1_000_000),
  reference: z.string().trim().max(80).optional().nullable(),
  periodStart: z.coerce.date().optional(),
  periodEnd: z.coerce.date(),
  planTier: z.enum(["FOUNDING", "PRO"]).optional(),
});

/**
 * Browser push services. The server POSTs to the endpoint, so anything else would let a user
 * point our push sender at arbitrary hosts (blind SSRF / request reflection).
 */
const PUSH_HOST_SUFFIXES = [
  "fcm.googleapis.com", // Chrome, Edge (Android), Samsung Internet, Opera
  "android.googleapis.com",
  "push.services.mozilla.com", // Firefox
  "notify.windows.com", // Edge (Windows)
  "push.apple.com", // Safari / iOS home-screen apps
];

export function isAllowedPushEndpoint(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    if (u.protocol !== "https:" || u.port || u.username || u.password) return false;
    const h = u.hostname.toLowerCase();
    return PUSH_HOST_SUFFIXES.some((s) => h === s || h.endsWith(`.${s}`));
  } catch {
    return false;
  }
}

export const pushSubscriptionSchema = z.object({
  endpoint: z.string().url().max(2000).refine(isAllowedPushEndpoint, "PUSH_ENDPOINT"),
  keys: z.object({ p256dh: z.string().min(1).max(200), auth: z.string().min(1).max(100) }),
});
