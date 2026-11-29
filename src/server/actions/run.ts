import "server-only";
import { refresh } from "next/cache";
import { unstable_rethrow } from "next/navigation";
import type { z } from "zod";
import { appCtx } from "../app-context";
import type { Ctx } from "../context";
import { AppError, isAppError } from "../errors";
import { requireUser, type CurrentUser } from "../auth/session";
import type { ActionResult } from "./result";
import { enforceRateLimit, type RateRule } from "../services/rate-limit";
import { logError } from "../log";

function fieldErrorsFrom(issues: z.core.$ZodIssue[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const i of issues) {
    const key = i.path.join(".") || "_";
    (out[key] ??= []).push(i.message);
  }
  return out;
}

export function failure(e: unknown): ActionResult<never> {
  if (isAppError(e)) {
    const issues = (e.meta?.issues ?? null) as z.core.$ZodIssue[] | null;
    return {
      ok: false,
      error: e.code,
      ...(issues ? { fieldErrors: fieldErrorsFrom(issues) } : {}),
      ...(e.meta && !issues ? { meta: e.meta } : {}),
    };
  }
  logError("[action] unexpected error", e);
  return { ok: false, error: "INTERNAL" };
}

interface RunOpts {
  /** Refresh the client router after success (default true). */
  refresh?: boolean;
  /** Per-user rate limit, checked after authentication and before the service runs. */
  rateLimit?: RateRule;
}

/**
 * Standard action pipeline: authenticate → validate (Zod) → call service → refresh.
 * Services enforce role + ownership using the authenticated user's id.
 */
export async function runAuthed<S extends z.ZodType, T>(
  schema: S,
  input: unknown,
  fn: (args: { user: CurrentUser; data: z.infer<S>; ctx: Ctx }) => Promise<T>,
  opts: RunOpts = {},
): Promise<ActionResult<T>> {
  try {
    const user = await requireUser();
    const ctx = appCtx();
    if (opts.rateLimit) await enforceRateLimit(ctx.db, opts.rateLimit, user.id, ctx.now());
    const parsed = schema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "VALIDATION", fieldErrors: fieldErrorsFrom(parsed.error.issues) };
    }
    const data = await fn({ user, data: parsed.data, ctx });
    if (opts.refresh !== false) refresh();
    return { ok: true, data };
  } catch (e) {
    unstable_rethrow(e); // let redirect()/notFound() through
    return failure(e);
  }
}

export { AppError };
