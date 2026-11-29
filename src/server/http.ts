import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import { httpStatusFor, isAppError } from "./errors";
import { logError } from "./log";

export function jsonError(e: unknown) {
  if (isAppError(e)) {
    const retry = e.code === "RATE_LIMITED" ? Number(e.meta?.retryAfterS) : NaN;
    return NextResponse.json(
      { ok: false, error: e.code },
      {
        status: httpStatusFor(e.code),
        headers: Number.isFinite(retry) ? { "Retry-After": String(retry) } : undefined,
      },
    );
  }
  logError("[api] unexpected error", e);
  return NextResponse.json({ ok: false, error: "INTERNAL" }, { status: 500 });
}

/**
 * CSRF guard for cookie-authenticated JSON route handlers: require Origin (or Referer) to match
 * the request host. (Server Actions have this built in.)
 */
export function isSameOrigin(req: NextRequest): boolean {
  const origin = req.headers.get("origin") ?? req.headers.get("referer");
  if (!origin) return false;
  try {
    const o = new URL(origin);
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    return o.host === host;
  } catch {
    return false;
  }
}

export function forbiddenOrigin() {
  return NextResponse.json({ ok: false, error: "FORBIDDEN" }, { status: 403 });
}
