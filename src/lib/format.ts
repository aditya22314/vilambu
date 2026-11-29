import { APP_TIME_ZONE } from "./time";

const intlLocale = (locale: string) => (locale === "ml" ? "ml-IN" : "en-IN");

/** "Saturday, 12 December" in IST. */
export function formatLongDate(d: Date | string, locale = "en"): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone: APP_TIME_ZONE,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(d));
}

/** "12 Dec" in IST. */
export function formatShortDate(d: Date | string, locale = "en"): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone: APP_TIME_ZONE,
    day: "numeric",
    month: "short",
  }).format(new Date(d));
}

/** Hours between two dates, rounded to 0.5. */
export function durationHours(from: Date | string, to: Date | string): number {
  const h = (new Date(to).getTime() - new Date(from).getTime()) / 3_600_000;
  return Math.round(h * 2) / 2;
}

/** Google Maps link for a venue (mapsUrl if the caterer pasted one). */
export function venueMapHref(e: { mapsUrl?: string | null; venueLat: number; venueLng: number }) {
  return e.mapsUrl || `https://www.google.com/maps/search/?api=1&query=${e.venueLat},${e.venueLng}`;
}

/** "+919876543210" → "98765 43210" for display. */
export function displayPhone(e164: string): string {
  const m = /^\+91(\d{5})(\d{5})$/.exec(e164);
  return m ? `${m[1]} ${m[2]}` : e164;
}

export function isDeletedPhone(phone: string) {
  return phone.startsWith("deleted:");
}

/** 250 → "250 m", 1840 → "1.8 km" (same in both locales). */
export function formatDistance(m: number): string {
  return m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${Math.round(m)} m`;
}
