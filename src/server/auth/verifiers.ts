import { z } from "zod";
import { AppError } from "../errors";
import { config } from "../config";
import { isE164, normalizeIndianPhone } from "@/lib/phone";

/**
 * Pluggable phone verification for POST /api/auth/session.
 * - FirebaseVerifier: body { idToken } — Firebase Phone Auth ID token verified against Google's public keys (see firebase-admin.ts).
 * - DevBypassVerifier: body { phone, otp: "000000" } — only when AUTH_DEV_BYPASS=true and
 *   NODE_ENV !== "production".
 */
export interface PhoneVerifier {
  readonly name: string;
  verify(body: unknown): Promise<{ phone: string }>;
}

const devBody = z.object({ phone: z.string().min(6).max(20), otp: z.string().min(4).max(8) });
const firebaseBody = z.object({ idToken: z.string().min(20).max(4096) });

export const DEV_OTP = "000000";

export class DevBypassVerifier implements PhoneVerifier {
  readonly name = "dev-bypass";
  async verify(body: unknown) {
    if (!config.devAuthBypass) throw new AppError("FORBIDDEN", "dev bypass disabled");
    const parsed = devBody.safeParse(body);
    if (!parsed.success) throw new AppError("VALIDATION");
    const phone = normalizeIndianPhone(parsed.data.phone);
    if (!phone) throw new AppError("INVALID_PHONE");
    if (parsed.data.otp !== DEV_OTP) throw new AppError("INVALID_OTP");
    return { phone };
  }
}

export function firebaseAdminConfigured(): boolean {
  // Token verification only needs the project ID (Google's public keys verify the signature).
  return Boolean(process.env.FIREBASE_ADMIN_PROJECT_ID);
}

/** A Firebase sign-in older than this can't be exchanged for a session. */
export const MAX_AUTH_AGE_S = 10 * 60;

export class FirebaseVerifier implements PhoneVerifier {
  readonly name = "firebase";
  constructor(private readonly now: () => Date = () => new Date()) {}
  async verify(body: unknown) {
    const parsed = firebaseBody.safeParse(body);
    if (!parsed.success) throw new AppError("VALIDATION");
    if (!firebaseAdminConfigured())
      throw new AppError("AUTH_UNAVAILABLE", "firebase-admin not configured");
    const { getFirebaseAuth } = await import("./firebase-admin");
    let decoded: {
      phone_number?: string;
      auth_time?: number;
      firebase?: { sign_in_provider?: string };
    };
    try {
      // checkRevoked=true: a revoked/disabled Firebase user can't mint a session.
      decoded = await getFirebaseAuth().verifyIdToken(parsed.data.idToken, true);
    } catch {
      throw new AppError("INVALID_OTP", "invalid firebase token");
    }
    // Only fresh phone sign-ins mint a 90-day session: a leaked/replayed ID token (valid 1 h)
    // or one from another sign-in method is refused (Firebase session-cookie guidance).
    if (decoded.firebase?.sign_in_provider !== "phone") {
      throw new AppError("INVALID_OTP", "token is not a phone sign-in");
    }
    const nowS = Math.floor(this.now().getTime() / 1000);
    if (typeof decoded.auth_time !== "number" || nowS - decoded.auth_time > MAX_AUTH_AGE_S) {
      throw new AppError("INVALID_OTP", "sign-in is too old");
    }
    const phone = decoded.phone_number;
    if (!phone || !isE164(phone)) throw new AppError("INVALID_PHONE", "token has no phone_number");
    return { phone };
  }
}

/** Picks the verifier for a request body. */
export function verifierFor(body: unknown): PhoneVerifier {
  const isDevShape = typeof body === "object" && body !== null && "otp" in body && "phone" in body;
  if (isDevShape && config.devAuthBypass) return new DevBypassVerifier();
  return new FirebaseVerifier();
}
