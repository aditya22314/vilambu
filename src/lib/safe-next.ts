/**
 * Validates a `?next=` return path so login/onboarding can't be turned into an open redirect.
 * Only same-origin, absolute paths survive. Browsers treat `\` like `/` and strip tabs/newlines
 * inside URLs, so `/\evil.com` or `/%09/evil.com` would otherwise become `//evil.com`.
 */
export function safeNextPath(next: string | null | undefined, fallback = "/me"): string {
  if (typeof next !== "string" || next.length === 0 || next.length > 512) return fallback;
  if (!next.startsWith("/") || next.startsWith("//")) return fallback;
  // Backslashes and any control / whitespace characters are never part of our own paths.
  if (/[\\\s\u0000-\u001f\u007f]/.test(next)) return fallback;
  try {
    const base = "https://vilambu.invalid";
    const u = new URL(next, base);
    if (u.origin !== base) return fallback;
    return `${u.pathname}${u.search}${u.hash}`;
  } catch {
    return fallback;
  }
}
