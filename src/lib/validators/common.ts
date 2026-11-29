import { z } from "zod";
import { normalizeIndianPhone } from "@/lib/phone";
import { parseIstLocal } from "@/lib/time";

export const id = z.string().min(1).max(64);

/** Indian mobile → E.164. */
export const phoneSchema = z
  .string()
  .trim()
  .transform((v, ctx) => {
    const p = normalizeIndianPhone(v);
    if (!p) {
      ctx.addIssue({ code: "custom", message: "INVALID_PHONE" });
      return z.NEVER;
    }
    return p;
  });

/**
 * Accepts a Date, an ISO string with offset/Z, or a <input type="datetime-local"> value
 * ("2026-12-12T18:30") interpreted as Asia/Kolkata.
 */
export const dateInput = z.preprocess((v) => {
  if (typeof v === "string") {
    const local = parseIstLocal(v);
    if (local) return local;
    // A datetime-local shape that didn't parse (e.g. 31 Feb) must not fall through to Date(),
    // which would read it in the server's time zone.
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(v)) return v;
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? v : d;
  }
  return v;
}, z.date());

export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .nullable()
    .transform((v) => (v ? v : null));
