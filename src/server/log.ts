/**
 * Server logging helpers that keep personal data out of Vercel logs (DPDP minimisation).
 * Prisma errors echo query arguments (e.g. `{ phone: "+9198…" }`), and token-shaped strings
 * (JWTs, Firebase ID tokens, push endpoints) must never be logged either.
 */
const PHONE = /(?:\+?91[\s-]?|(?<!\d))[6-9]\d{4}[\s-]?\d{5}(?!\d)/g;
const JWT = /\beyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,}\b/g;
const LONG_SECRET = /\b[A-Za-z0-9_-]{40,}\b/g;

export function redact(text: string): string {
  return text.replace(JWT, "[token]").replace(PHONE, "[phone]").replace(LONG_SECRET, "[redacted]");
}

function describe(e: unknown): string {
  if (e instanceof Error) {
    const code = (e as { code?: unknown }).code;
    return `${e.name}${code ? ` (${String(code)})` : ""}: ${e.message}\n${e.stack?.split("\n").slice(1, 6).join("\n") ?? ""}`;
  }
  try {
    return JSON.stringify(e);
  } catch {
    return String(e);
  }
}

/** console.error with phone numbers and tokens scrubbed. */
export function logError(tag: string, e: unknown): void {
  console.error(tag, redact(describe(e)));
}
