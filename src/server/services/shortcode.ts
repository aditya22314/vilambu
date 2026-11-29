import { randomInt } from "node:crypto";

/** No 0/O, 1/I/L, U/V confusion. 29 symbols ^ 6 ≈ 594M codes. */
export const CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTWXYZ";
export const CODE_LENGTH = 6;

export function generateShortCode(length = CODE_LENGTH): string {
  let s = "";
  for (let i = 0; i < length; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return s;
}

export function isValidShortCode(code: string): boolean {
  return new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`).test(code);
}

/** Normalise user-typed codes (lowercase, spaces). */
export function normalizeShortCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, "");
}
