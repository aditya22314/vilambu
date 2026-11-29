import { z } from "zod";
import { AppError } from "../errors";
import { config } from "../config";
import { isE164, normalizeIndianPhone } from "@/lib/phone";

/**
 * Pluggable phone verification for POST /api/auth/session.
 * - FirebaseVerifier: body { idToken } — Firebase Phone Auth ID token verified with firebase-admin.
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
  return Boolean(
    process.env.FIREBASE_ADMIN_PROJECT_ID &&
    process.env.FIREBASE_ADMIN_CLIENT_EMAIL &&
    process.env.FIREBASE_ADMIN_PRIVATE_KEY,
  );
}

export class FirebaseVerifier implements PhoneVerifier {
  readonly name = "firebase";
  async verify(body: unknown) {
    const parsed = firebaseBody.safeParse(body);
    if (!parsed.success) throw new AppError("VALIDATION");
    if (!firebaseAdminConfigured())
      throw new AppError("AUTH_UNAVAILABLE", "firebase-admin not configured");
    const { getFirebaseAuth } = await import("./firebase-admin");
    let decoded: { phone_number?: string };
    try {
      // checkRevoked=true: a revoked/disabled Firebase user can't mint a session.
      decoded = await getFirebaseAuth().verifyIdToken(parsed.data.idToken, true);
    } catch {
      throw new AppError("INVALID_OTP", "invalid firebase token");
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
