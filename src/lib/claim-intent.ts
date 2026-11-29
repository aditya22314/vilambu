/**
 * Remembers which role a logged-out worker tapped ("I'm in" / "Join waitlist") so that after
 * login + onboarding the shift page can book it for them instead of making them find the role
 * and tap again. Stored only in this browser, only after a real tap, and only for 30 minutes,
 * so a crafted link can never book anyone by itself.
 */
export interface ClaimIntent {
  code: string;
  roleId: string;
  /** The role was already full when tapped (the button said "Join waitlist"). */
  waitlist: boolean;
  at: number;
}

const KEY = "vilambu:claim-intent";
export const INTENT_TTL_MS = 30 * 60_000;

export function parseIntent(raw: string | null, code: string, now: number): ClaimIntent | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<ClaimIntent>;
    if (
      typeof v.code !== "string" ||
      typeof v.roleId !== "string" ||
      typeof v.at !== "number" ||
      v.code.toUpperCase() !== code.toUpperCase() ||
      now - v.at > INTENT_TTL_MS ||
      v.at > now + 60_000
    ) {
      return null;
    }
    return { code: v.code, roleId: v.roleId, waitlist: v.waitlist === true, at: v.at };
  } catch {
    return null;
  }
}

function store(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null; // private mode / blocked storage: fall back to the normal flow
  }
}

export function saveIntent(i: Omit<ClaimIntent, "at">) {
  store()?.setItem(KEY, JSON.stringify({ ...i, at: Date.now() }));
}

export function readIntent(code: string): ClaimIntent | null {
  return parseIntent(store()?.getItem(KEY) ?? null, code, Date.now());
}

export function clearIntent() {
  store()?.removeItem(KEY);
}

/** "/s/ABC234?x" → "ABC234" (for the onboarding page, which only knows `next`). */
export function shiftCodeFromPath(path: string): string | null {
  const m = /^\/s\/([A-Za-z0-9]{4,12})(?:[/?#]|$)/.exec(path);
  return m ? m[1] : null;
}
