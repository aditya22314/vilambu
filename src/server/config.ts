/**
 * Server-side configuration read from env. Pure functions so tests can tweak process.env.
 */
function intEnv(name: string, fallback: number): number {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? Math.round(v) : fallback;
}

export const config = {
  get appUrl() {
    return (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  },
  get upiId() {
    return process.env.UPI_ID ?? "";
  },
  get supportWhatsapp() {
    return process.env.SUPPORT_WHATSAPP ?? "";
  },
  get adminPhones(): string[] {
    return (process.env.ADMIN_PHONES ?? "")
      .split(",")
      .map((p) => p.trim())
      .filter((p) => /^\+\d{8,15}$/.test(p));
  },
  get prices() {
    return {
      FOUNDING: intEnv("PRICE_FOUNDING", 499),
      PRO: intEnv("PRICE_PRO", 999),
      PER_EVENT: intEnv("PRICE_PER_EVENT", 149),
    };
  },
  /** Dev OTP bypass. Never true in production builds. */
  get devAuthBypass() {
    return process.env.AUTH_DEV_BYPASS === "true" && process.env.NODE_ENV !== "production";
  },
};

/** Business constants (Spec Section 7). */
export const RULES = {
  TRIAL_DAYS: 14,
  CHECKIN_RADIUS_M: 300,
  CHECKIN_OPENS_BEFORE_MIN: 60,
  PROMOTION_CONFIRM_MIN: 60,
  PROMOTION_STOP_BEFORE_REPORT_MIN: 60,
  COMPLETE_AFTER_END_HOURS: 2,
  CORRECTION_WINDOW_HOURS: 48,
  SCORE_MIN_COUNTED: 3,
  LATE_DROP_WEIGHT: 0.5,
  /** If the reconfirm job runs late, give people at least this long to answer. */
  RECONFIRM_MIN_ANSWER_MIN: 30,
  /** Roles allowed to create/edit/cancel events. Spec table: OWNER only. */
  EVENT_EDITOR_ROLES: ["OWNER"] as const,
  /** Roles allowed to manage rosters / check-ins / no-shows. */
  ROSTER_ROLES: ["OWNER", "SUPERVISOR"] as const,
  SESSION_DAYS: 90,
} as const;

export { AREAS } from "@/lib/constants";
