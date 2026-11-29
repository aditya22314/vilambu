/**
 * Phone helpers. We store E.164 (+91XXXXXXXXXX). Input may be "98765 43210",
 * "+91 98765-43210", "09876543210", "919876543210".
 */
const INDIAN_MOBILE = /^[6-9]\d{9}$/;

export function normalizeIndianPhone(input: string): string | null {
  const digits = input.replace(/[^\d+]/g, "");
  let d = digits.startsWith("+") ? digits.slice(1) : digits;
  if (d.startsWith("0") && d.length === 11) d = d.slice(1);
  if (d.startsWith("91") && d.length === 12) d = d.slice(2);
  if (!INDIAN_MOBILE.test(d)) return null;
  return `+91${d}`;
}

/** Accepts any E.164 (used for Firebase-verified numbers which may be non-Indian in testing). */
export function isE164(phone: string): boolean {
  return /^\+[1-9]\d{7,14}$/.test(phone);
}

/** Digits only, for wa.me links (wa.me/919876543210). */
export function waDigits(phone: string): string {
  return phone.replace(/\D/g, "");
}

export function maskPhone(phone: string): string {
  if (phone.length < 6) return phone;
  return `${phone.slice(0, 3)}•••••${phone.slice(-4)}`;
}
