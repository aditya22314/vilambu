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

/**
 * Firebase Phone Auth. The SDK is loaded lazily so worker pages don't ship it until login.
 * Config comes from NEXT_PUBLIC_FIREBASE_* (inlined at build time).
 */
type Confirmation = { confirm(code: string): Promise<{ user: { getIdToken(): Promise<string> } }> };
let confirmation: Confirmation | null = null;
let verifier: { clear(): void } | null = null;

async function firebaseAuth() {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN;
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!apiKey || !authDomain || !projectId) throw new OtpError("AUTH_UNAVAILABLE");
  const [{ initializeApp, getApps }, authMod] = await Promise.all([
    import("firebase/app"),
    import("firebase/auth"),
  ]);
  const app = getApps()[0] ?? initializeApp({ apiKey, authDomain, projectId });
  const auth = authMod.getAuth(app);
  auth.languageCode = document.documentElement.lang || "ml";
  return { auth, authMod };
}

function mapFirebaseError(e: unknown): OtpError {
  if (e instanceof OtpError) return e;
  const code = (e as { code?: string })?.code ?? "";
  // Firebase error codes carry no personal data; logging them makes login failures diagnosable.
  console.warn("[vilambu-auth]", code || (e as Error)?.message);
  if (code.includes("invalid-verification-code") || code.includes("code-expired"))
    return new OtpError("INVALID_OTP");
  if (code.includes("invalid-phone-number")) return new OtpError("INVALID_PHONE");
  if (code.includes("too-many-requests") || code.includes("quota-exceeded"))
    return new OtpError("RATE_LIMITED");
  if (code.includes("network-request-failed")) return new OtpError("INTERNAL");
  return new OtpError("AUTH_UNAVAILABLE");
}

export const firebaseOtpProvider: OtpProvider = {
  async start(phoneE164) {
    try {
      const { auth, authMod } = await firebaseAuth();
      verifier?.clear();
      const v = new authMod.RecaptchaVerifier(auth, RECAPTCHA_CONTAINER_ID, { size: "invisible" });
      verifier = v;
      confirmation = await authMod.signInWithPhoneNumber(auth, phoneE164, v);
    } catch (e) {
      verifier?.clear();
      verifier = null;
      throw mapFirebaseError(e);
    }
  },
  async verify(_phone, code) {
    if (!confirmation) throw new OtpError("INVALID_OTP");
    let idToken: string;
    try {
      const cred = await confirmation.confirm(code);
      idToken = await cred.user.getIdToken();
    } catch (e) {
      throw mapFirebaseError(e);
    }
    const res = await postSession({ idToken });
    confirmation = null;
    verifier?.clear();
    verifier = null;
    // Our own session cookie is the source of truth; drop Firebase's local session.
    void firebaseAuth()
      .then(({ auth }) => auth.signOut())
      .catch(() => {});
    return res;
  },
};
