import "server-only";
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from "jose";

/**
 * Firebase ID-token verification without firebase-admin.
 *
 * firebase-admin → jwks-rsa does `require("jose")`, and jose v6 is ESM-only, which crashes on
 * Vercel's runtime (ERR_REQUIRE_ESM). Firebase documents how to verify ID tokens with any JWT
 * library: RS256, signed by Google's securetoken keys, aud = project ID,
 * iss = https://securetoken.google.com/<projectId>, non-empty sub, auth_time in the past.
 *
 * Not done here: the revocation check (`checkRevoked`), which needs the Admin API. Our own
 * session is minted only for a sign-in younger than 10 minutes, and logout revokes our session.
 */
const GOOGLE_JWKS = createRemoteJWKSet(
  new URL(
    "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com",
  ),
);

export type DecodedIdToken = JWTPayload & {
  phone_number?: string;
  auth_time?: number;
  firebase?: { sign_in_provider?: string };
};

export function getFirebaseAuth() {
  return {
    // Same shape as firebase-admin's Auth#verifyIdToken; the second argument is accepted and ignored.
    async verifyIdToken(idToken: string, _checkRevoked?: boolean): Promise<DecodedIdToken> {
      const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
      if (!projectId) throw new Error("FIREBASE_ADMIN_PROJECT_ID not set");
      const { payload } = await jwtVerify(idToken, GOOGLE_JWKS, {
        algorithms: ["RS256"],
        audience: projectId,
        issuer: `https://securetoken.google.com/${projectId}`,
      });
      const nowS = Math.floor(Date.now() / 1000);
      if (!payload.sub) throw new Error("token has no subject");
      const authTime = (payload as DecodedIdToken).auth_time;
      if (typeof authTime !== "number" || authTime > nowS + 60) throw new Error("bad auth_time");
      return payload as DecodedIdToken;
    },
  };
}
