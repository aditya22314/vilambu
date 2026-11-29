import { NextResponse, type NextRequest } from "next/server";
import { buildCsp, makeNonce } from "@/lib/security-headers";

/**
 * Per-request CSP nonce for HTML pages (see src/lib/security-headers.ts). Next.js reads the
 * nonce from the request's Content-Security-Policy header and applies it to its scripts.
 * Auth is NOT done here: every page, action and route handler checks the session itself.
 */
export function proxy(request: NextRequest) {
  const nonce = makeNonce();
  const csp = buildCsp({ nonce, dev: process.env.NODE_ENV === "development" });
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);
  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);
  return response;
}

export const config = {
  matcher: [
    {
      // Pages only: not API routes, Next's static files, or files in public/.
      source:
        "/((?!api/|_next/static|_next/image|favicon.ico|icon|apple-icon|manifest.webmanifest|sw.js|.*\\.(?:png|svg|ico|jpg|jpeg|webp|txt|xml|js|css|woff2?)$).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
