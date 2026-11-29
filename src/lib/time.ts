export const APP_TIME_ZONE = "Asia/Kolkata";
export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

export const addMinutes = (d: Date, m: number) => new Date(d.getTime() + m * MINUTE);
export const addHours = (d: Date, h: number) => new Date(d.getTime() + h * HOUR);
export const addDays = (d: Date, days: number) => new Date(d.getTime() + days * DAY);
export const minDate = (...ds: Date[]) => new Date(Math.min(...ds.map((d) => d.getTime())));
export const maxDate = (...ds: Date[]) => new Date(Math.max(...ds.map((d) => d.getTime())));

function intlLocale(locale: string) {
  return locale === "ml" ? "ml-IN" : "en-IN";
}

/** "7:30 PM" in IST */
export function formatTime(d: Date, locale = "en"): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone: APP_TIME_ZONE,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(d);
}

/** "Sat, 12 Dec" in IST */
export function formatDate(d: Date, locale = "en"): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone: APP_TIME_ZONE,
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(d);
}

/** "12 Dec 2026, 7:30 PM" in IST */
export function formatDateTime(d: Date, locale = "en"): string {
  return new Intl.DateTimeFormat(intlLocale(locale), {
    timeZone: APP_TIME_ZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(d);
}

/** Stable "2026-12-12 19:30" IST string, used in CSV exports. */
export function formatIsoLocal(d: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: APP_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}`;
}

/**
 * Parse a "YYYY-MM-DDTHH:mm" value from <input type="datetime-local"> as IST and return UTC Date.
 */
export function parseIstLocal(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number);
  // IST is UTC+05:30 with no DST.
  return new Date(Date.UTC(y, mo - 1, d, h, mi) - (5 * 60 + 30) * MINUTE);
}

/** Inverse of parseIstLocal, for prefilling datetime-local inputs. */
export function toIstLocalInput(d: Date): string {
  return formatIsoLocal(d).replace(" ", "T");
}
