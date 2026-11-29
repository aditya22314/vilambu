import { RULES } from "../config";
import type { Db } from "./shared";

/**
 * Score = attended / (attended + noShow + 0.5 × lateDrop), only when
 * attended + noShow + lateDrop >= 3; otherwise null ("New"). (Spec 7.6)
 */
export function computeScore(c: {
  attended: number;
  noShow: number;
  lateDrop: number;
}): number | null {
  const counted = c.attended + c.noShow + c.lateDrop;
  if (counted < RULES.SCORE_MIN_COUNTED) return null;
  const denom = c.attended + c.noShow + RULES.LATE_DROP_WEIGHT * c.lateDrop;
  if (denom <= 0) return null;
  return Math.round((c.attended / denom) * 1000) / 1000;
}

export function countedShifts(p: {
  attendedCount: number;
  noShowCount: number;
  lateDropCount: number;
}) {
  return p.attendedCount + p.noShowCount + p.lateDropCount;
}

/** True if the worker qualifies for a priority window with the given minimum score. */
export function meetsPriority(
  profile: {
    score: number | null;
    attendedCount: number;
    noShowCount: number;
    lateDropCount: number;
  } | null,
  minScore: number,
): boolean {
  if (!profile || profile.score === null) return false;
  if (countedShifts(profile) < RULES.SCORE_MIN_COUNTED) return false;
  return profile.score >= minScore;
}

/**
 * Recompute a worker's cached counters + score from their claims (source of truth):
 * - attended: CHECKED_IN on COMPLETED events
 * - noShow:   NO_SHOW on COMPLETED events
 * - lateDrop: claims flagged lateDrop (any event)
 * Idempotent; safe to call any time (e.g. after supervisor corrections).
 */
export async function recomputeWorkerScore(db: Db, userId: string) {
  const [attended, noShow, lateDrop] = await Promise.all([
    db.claim.count({ where: { userId, status: "CHECKED_IN", event: { status: "COMPLETED" } } }),
    db.claim.count({ where: { userId, status: "NO_SHOW", event: { status: "COMPLETED" } } }),
    db.claim.count({ where: { userId, lateDrop: true } }),
  ]);
  const score = computeScore({ attended, noShow, lateDrop });
  const res = await db.workerProfile.updateMany({
    where: { userId },
    data: { attendedCount: attended, noShowCount: noShow, lateDropCount: lateDrop, score },
  });
  return { attended, noShow, lateDrop, score, updated: res.count > 0 };
}

export async function recomputeScores(db: Db, userIds: Iterable<string>) {
  for (const id of new Set(userIds)) await recomputeWorkerScore(db, id);
}
