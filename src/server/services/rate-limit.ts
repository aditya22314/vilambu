import { AppError } from "../errors";
import type { Db } from "./shared";

/**
 * Fixed-window rate limiter backed by Postgres (one row per key), so limits hold across
 * Vercel serverless instances without Redis. One atomic upsert per check:
 *   - first hit / expired window → count = 1, resetAt = now + window
 *   - otherwise                  → count + 1
 * Expired rows are purged by `purgeRateLimits` (daily cron).
 */
export interface RateRule {
  /** Bucket name, e.g. "claim". Combined with the subject (user id / IP) into the key. */
  name: string;
  limit: number;
  windowSec: number;
}

/** Limits per action. Generous for real use (a supervisor adds a 60-person walk-in crew), tight for scripts. */
export const RATE_RULES = {
  /**
   * POST /api/auth/session per client IP. Loose on purpose: Indian mobile carriers put many
   * phones behind one CGNAT address, and a whole crew may log in at the venue at once.
   */
  sessionIp: { name: "session-ip", limit: 120, windowSec: 10 * 60 },
  /** POST /api/auth/session per verified phone. */
  sessionPhone: { name: "session-phone", limit: 10, windowSec: 60 * 60 },
  claim: { name: "claim", limit: 30, windowSec: 60 * 60 },
  claimChange: { name: "claim-change", limit: 40, windowSec: 60 * 60 },
  checkIn: { name: "checkin", limit: 30, windowSec: 60 * 60 },
  addWorker: { name: "add-worker", limit: 200, windowSec: 60 * 60 },
  addMember: { name: "add-member", limit: 20, windowSec: 24 * 60 * 60 },
  createCaterer: { name: "create-caterer", limit: 5, windowSec: 24 * 60 * 60 },
  createEvent: { name: "create-event", limit: 60, windowSec: 24 * 60 * 60 },
  mapsResolve: { name: "maps-resolve", limit: 30, windowSec: 10 * 60 },
  pushSubscribe: { name: "push-subscribe", limit: 20, windowSec: 60 * 60 },
  profile: { name: "profile", limit: 30, windowSec: 60 * 60 },
} as const satisfies Record<string, RateRule>;

export interface RateResult {
  allowed: boolean;
  count: number;
  resetAt: Date;
}

export async function hitRateLimit(
  db: Db,
  rule: RateRule,
  subject: string,
  now: Date = new Date(),
): Promise<RateResult> {
  const key = `${rule.name}:${subject}`.slice(0, 200);
  const resetAt = new Date(now.getTime() + rule.windowSec * 1000);
  const rows = await db.$queryRaw<{ count: number; resetAt: Date }[]>`
    INSERT INTO "RateLimit" ("key", "count", "resetAt")
    VALUES (${key}, 1, ${resetAt})
    ON CONFLICT ("key") DO UPDATE SET
      "count"   = CASE WHEN "RateLimit"."resetAt" <= ${now} THEN 1 ELSE "RateLimit"."count" + 1 END,
      "resetAt" = CASE WHEN "RateLimit"."resetAt" <= ${now} THEN ${resetAt} ELSE "RateLimit"."resetAt" END
    RETURNING "count", "resetAt"`;
  const row = rows[0];
  return { allowed: row.count <= rule.limit, count: row.count, resetAt: row.resetAt };
}

/** Throws AppError("RATE_LIMITED", { retryAfterS }) when the subject is over the limit. */
export async function enforceRateLimit(
  db: Db,
  rule: RateRule,
  subject: string,
  now: Date = new Date(),
): Promise<void> {
  const r = await hitRateLimit(db, rule, subject, now);
  if (!r.allowed) {
    const retryAfterS = Math.max(1, Math.ceil((r.resetAt.getTime() - now.getTime()) / 1000));
    throw new AppError("RATE_LIMITED", `rate limit ${rule.name}`, { retryAfterS });
  }
}

export async function purgeRateLimits(db: Db, now: Date = new Date()) {
  const r = await db.rateLimit.deleteMany({ where: { resetAt: { lt: now } } });
  return r.count;
}

/**
 * Client IP for rate limiting. On Vercel `x-real-ip` / the first `x-forwarded-for` hop is set
 * by the edge (clients can't spoof it there); elsewhere it is best-effort.
 */
export function clientIp(headers: Headers): string {
  const real = headers.get("x-real-ip")?.trim();
  if (real) return real.slice(0, 64);
  const fwd = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return (fwd || "unknown").slice(0, 64);
}
