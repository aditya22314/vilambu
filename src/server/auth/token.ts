import { SignJWT, jwtVerify } from "jose";
import { RULES } from "../config";

/** Pure JWT helpers (no Next.js imports) so they are unit-testable. */
export const SESSION_COOKIE = "vilambu_session";
export const SESSION_MAX_AGE_S = RULES.SESSION_DAYS * 24 * 3600;
const ISSUER = "vilambu";

function secretKey(): Uint8Array {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error("SESSION_SECRET must be set (>= 32 chars)");
  return new TextEncoder().encode(s);
}

export interface SessionClaims {
  userId: string;
  /** User.sessionVersion when the token was minted; a bump revokes the token. */
  sessionVersion: number;
}

export async function signSessionToken(
  userId: string,
  now = new Date(),
  sessionVersion = 0,
): Promise<string> {
  const iat = Math.floor(now.getTime() / 1000);
  return new SignJWT({ sv: sessionVersion })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuer(ISSUER)
    .setIssuedAt(iat)
    .setExpirationTime(iat + SESSION_MAX_AGE_S)
    .sign(secretKey());
}

export async function verifySessionToken(token: string): Promise<SessionClaims | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey(), {
      issuer: ISSUER,
      algorithms: ["HS256"],
    });
    if (typeof payload.sub !== "string" || !payload.sub) return null;
    const sv = typeof payload.sv === "number" && Number.isInteger(payload.sv) ? payload.sv : 0;
    return { userId: payload.sub, sessionVersion: sv };
  } catch {
    return null;
  }
}
