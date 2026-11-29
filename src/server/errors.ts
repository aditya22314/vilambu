/**
 * Domain errors thrown by services. Actions convert them to `{ ok: false, error: code }`.
 * UI should map `code` to a translated message (messages key `errors.<CODE>`).
 */
export const ERROR_CODES = [
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "NOT_FOUND",
  "VALIDATION",
  "NEEDS_ONBOARDING",
  "ALREADY_ONBOARDED",
  "EVENT_NOT_OPEN",
  "EVENT_NOT_STARTED_CLAIMS",
  "EVENT_STARTED",
  "EVENT_FINISHED",
  "EVENT_LOCKED",
  "PRIORITY_WINDOW",
  "ALREADY_CLAIMED",
  "ROLE_FULL",
  "INVALID_STATUS",
  "RECONFIRM_DEADLINE_PASSED",
  "CHECKIN_TOO_EARLY",
  "CHECKIN_CLOSED",
  "CORRECTION_WINDOW_CLOSED",
  "HEADCOUNT_BELOW_CONFIRMED",
  "ROLE_HAS_CLAIMS",
  "PLAN_EXPIRED",
  "ALREADY_MEMBER",
  "LAST_OWNER",
  "SOLE_OWNER",
  "INVALID_PHONE",
  "INVALID_OTP",
  "AUTH_UNAVAILABLE",
  "RATE_LIMITED",
  /** Client-side only: the request never reached the server (see src/lib/call-action.ts). */
  "NETWORK",
  "INTERNAL",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly meta?: Record<string, unknown>;
  constructor(code: ErrorCode, message?: string, meta?: Record<string, unknown>) {
    super(message ?? code);
    this.name = "AppError";
    this.code = code;
    this.meta = meta;
  }
}

export function isAppError(e: unknown): e is AppError {
  return e instanceof AppError;
}

export const HTTP_STATUS: Partial<Record<ErrorCode, number>> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  VALIDATION: 400,
  INVALID_PHONE: 400,
  INVALID_OTP: 401,
  RATE_LIMITED: 429,
  AUTH_UNAVAILABLE: 503,
  INTERNAL: 500,
};

export function httpStatusFor(code: ErrorCode): number {
  return HTTP_STATUS[code] ?? 409;
}
