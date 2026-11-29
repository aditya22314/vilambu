/**
 * Phone-OTP providers for <PhoneLogin>. The UI never talks to Firebase directly — swap the
 * provider, keep the screen.
 *
 * INTEGRATION AGENT: implement `firebaseOtpProvider`:
 *   start():  RecaptchaVerifier(auth, RECAPTCHA_CONTAINER_ID, { size: "invisible" }) +
 *             signInWithPhoneNumber(auth, phone, verifier) → keep the ConfirmationResult
 *   verify(): confirmationResult.confirm(code) → user.getIdToken() → postSession({ idToken })
 * Throw `new OtpError(code)` with an ErrorCode (INVALID_OTP, RATE_LIMITED, …) on failure.
 */
import type { ErrorCode } from "@/server/errors";

export const RECAPTCHA_CONTAINER_ID = "recaptcha-container";

export interface SessionResponse {
  ok: true;
  needsOnboarding: boolean;
  isCatererMember: boolean;
  isAdmin: boolean;
}

export class OtpError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code);
  }
}

export interface OtpProvider {
  /** Send the SMS code to an E.164 number. */
  start(phoneE164: string): Promise<void>;
  /** Check the code and create our session cookie. */
  verify(phoneE164: string, code: string): Promise<SessionResponse>;
}

export async function postSession(body: Record<string, string>): Promise<SessionResponse> {
  const res = await fetch("/api/auth/session", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => null);
  const json = res ? await res.json().catch(() => null) : null;
  if (!json?.ok) throw new OtpError((json?.error as ErrorCode) ?? "INTERNAL");
  return json as SessionResponse;
}

/** AUTH_DEV_BYPASS: no SMS; the server accepts OTP 000000 in development only. */
export const devOtpProvider: OtpProvider = {
  async start() {},
  verify: (phone, code) => postSession({ phone, otp: code }),
};

/** Placeholder until Firebase Phone Auth is wired. */
export const firebaseOtpProvider: OtpProvider = {
  async start() {
    throw new OtpError("AUTH_UNAVAILABLE");
  },
  async verify() {
    throw new OtpError("AUTH_UNAVAILABLE");
  },
};
