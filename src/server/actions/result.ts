import type { ErrorCode } from "../errors";

/** Return type of every server action. Never throws to the client (except redirects). */
export type ActionResult<T = null> =
  | { ok: true; data: T }
  | {
      ok: false;
      /** Map to a message with t(`errors.${error}`) */
      error: ErrorCode;
      /** Zod field errors for forms (VALIDATION) — values are message codes. */
      fieldErrors?: Record<string, string[]>;
      meta?: Record<string, unknown>;
    };
