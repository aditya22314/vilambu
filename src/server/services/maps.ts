import { coordsFromMapsUrl, isShortMapsLink, placeNameFromMapsUrl } from "@/lib/maps";

/** Hosts a Google Maps short link may redirect through. Anything else stops the lookup (no SSRF). */
const ALLOWED_HOSTS = new Set([
  "maps.app.goo.gl",
  "goo.gl",
  "google.com",
  "www.google.com",
  "maps.google.com",
  "google.co.in",
  "www.google.co.in",
  "maps.google.co.in",
  "consent.google.com",
]);
const MAX_HOPS = 4;
/** Whole lookup budget, all hops together (a server action must not hang on a slow host). */
const TOTAL_BUDGET_MS = 8000;
const HOP_TIMEOUT_MS = 4000;

/** https, an allowlisted Google host, default port, no credentials. */
function allowedUrl(u: URL): boolean {
  return (
    u.protocol === "https:" &&
    ALLOWED_HOSTS.has(u.hostname.toLowerCase()) &&
    u.port === "" &&
    u.username === "" &&
    u.password === ""
  );
}

export interface ResolvedMapsLink {
  url: string;
  lat: number;
  lng: number;
  name: string | null;
}

/**
 * Follows a maps.app.goo.gl share link (the format the Google Maps app shares) to the full URL
 * and reads the pin out of it. Only HEAD/GET to Google hosts, no body read, 4 s per hop.
 * Returns null if it can't find coordinates; the caterer then drops the pin by hand.
 */
export async function resolveMapsLink(
  input: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ResolvedMapsLink | null> {
  if (!isShortMapsLink(input)) return null;
  const deadline = Date.now() + TOTAL_BUDGET_MS;
  let current = input;
  for (let hop = 0; hop < MAX_HOPS; hop++) {
    let u: URL;
    try {
      u = new URL(current);
    } catch {
      return null;
    }
    if (!allowedUrl(u)) return null;
    // consent.google.com wraps the real URL in ?continue=
    if (u.hostname === "consent.google.com") {
      const cont = u.searchParams.get("continue");
      if (!cont) return null;
      current = cont;
      continue;
    }
    const direct = coordsFromMapsUrl(current);
    if (direct && hop > 0) return { url: current, ...direct, name: placeNameFromMapsUrl(current) };
    const left = deadline - Date.now();
    if (left <= 0) return null;
    let res: Response;
    try {
      res = await fetchImpl(current, {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(Math.min(HOP_TIMEOUT_MS, left)),
        headers: { "user-agent": "Mozilla/5.0 (Linux; Android 10) Vilambu" },
      });
    } catch {
      return null;
    }
    // Only the Location header is used: never download the body.
    await res.body?.cancel().catch(() => undefined);
    const next = res.headers.get("location");
    if (next && next.length > 4000) return null;
    if (res.status >= 300 && res.status < 400 && next) {
      current = new URL(next, current).toString();
      continue;
    }
    return null;
  }
  const last = coordsFromMapsUrl(current);
  return last ? { url: current, ...last, name: placeNameFromMapsUrl(current) } : null;
}
