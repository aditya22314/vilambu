/** Google Maps link helpers (pure; used by the event form and the server-side link resolver). */

const valid = (lat: number, lng: number) =>
  Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

/**
 * Reads coordinates out of a Google Maps URL. The place marker (`!3d…!4d…`) wins over the
 * viewport centre (`@lat,lng`), which can be hundreds of metres off — enough to break the
 * 300 m check-in radius.
 */
export function coordsFromMapsUrl(url: string): { lat: number; lng: number } | null {
  const patterns = [
    /!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/,
    /[?&](?:q|query|ll|destination|center)=(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/,
    /@(-?\d{1,2}\.\d+),\s*(-?\d{1,3}\.\d+)/,
  ];
  let text = url;
  try {
    text = decodeURIComponent(url);
  } catch {
    // keep raw
  }
  for (const re of patterns) {
    const m = re.exec(text);
    if (m) {
      const lat = Number(m[1]);
      const lng = Number(m[2]);
      if (valid(lat, lng)) return { lat, lng };
    }
  }
  return null;
}

/**
 * What people actually paste is Google Maps' share text, e.g.
 *   "Jawahar Auditorium\nFort Rd, Kannur\nhttps://maps.app.goo.gl/AbC123"
 * Returns the first https URL and the lines before it (name, then address), if any.
 */
export function parseMapsShare(text: string): {
  url: string | null;
  name: string | null;
  address: string | null;
} {
  const m = /https:\/\/[^\s<>"']+/i.exec(text);
  const url = m ? m[0].replace(/[).,]+$/, "") : null;
  const before = (m ? text.slice(0, m.index) : "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  return { url, name: before[0] ?? null, address: before.slice(1).join(", ") || null };
}

/** Short share links that need a redirect lookup (server-side) before they show coordinates. */
export function isShortMapsLink(url: string): boolean {
  try {
    const u = new URL(url);
    return (
      u.protocol === "https:" &&
      (u.hostname === "maps.app.goo.gl" ||
        (u.hostname === "goo.gl" && u.pathname.startsWith("/maps")))
    );
  } catch {
    return false;
  }
}

/** "…/maps/place/Jawahar+Auditorium/@…" → "Jawahar Auditorium". */
export function placeNameFromMapsUrl(url: string): string | null {
  const m = /\/maps\/place\/([^/@?]+)/.exec(url);
  if (!m) return null;
  try {
    const name = decodeURIComponent(m[1].replace(/\+/g, " ")).trim();
    return name && !/^-?\d+\.\d+,/.test(name) ? name : null;
  } catch {
    return null;
  }
}

const GOOGLE_HOSTS = new Set(["google.com", "www.google.com", "google.co.in", "www.google.co.in"]);

/**
 * The venue "map" link is shown to workers on the public shift page, so it must really be a
 * map: Google Maps (incl. share short links), Apple Maps or OpenStreetMap. Anything else could
 * be used to send servers to a phishing page under the caterer's name.
 */
export function isTrustedMapsUrl(url: string): boolean {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.port || u.username || u.password) return false;
  const h = u.hostname.toLowerCase();
  if (h === "maps.app.goo.gl" || h === "maps.google.com" || h === "maps.google.co.in") return true;
  if (h === "goo.gl") return u.pathname.startsWith("/maps");
  if (GOOGLE_HOSTS.has(h)) return u.pathname === "/maps" || u.pathname.startsWith("/maps/");
  return h === "maps.apple.com" || h === "www.openstreetmap.org" || h === "openstreetmap.org";
}
