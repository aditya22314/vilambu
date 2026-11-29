/**
 * Security headers (pure; used by next.config.ts and src/proxy.ts, unit-tested).
 *
 * CSP is nonce-based ('strict-dynamic'): every page is rendered per request, so the proxy
 * mints a nonce and Next.js stamps it on its own scripts. Scripts those scripts add at runtime
 * (Leaflet chunk, Firebase Auth → reCAPTCHA) inherit trust through 'strict-dynamic'; the host
 * list is only a fallback for browsers without CSP3.
 */
const FIREBASE_AUTH = [
  "https://www.google.com",
  "https://www.gstatic.com",
  "https://apis.google.com",
  "https://*.googleapis.com",
  "https://*.firebaseapp.com",
];
const OSM_TILES = ["https://tile.openstreetmap.org", "https://*.tile.openstreetmap.org"];

export function buildCsp(opts: { nonce: string; dev?: boolean }): string {
  const { nonce, dev = false } = opts;
  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": [
      "'self'",
      `'nonce-${nonce}'`,
      "'strict-dynamic'",
      "https://www.google.com",
      "https://www.gstatic.com",
      "https://apis.google.com",
      // React needs eval in development only (error overlays / stack reconstruction).
      ...(dev ? ["'unsafe-eval'"] : []),
    ],
    // Inline style attributes come from React (SSR), Radix, Leaflet and reCAPTCHA; the CSS
    // itself is inlined by `experimental.inlineCss`. Styles can't run code, so this is accepted.
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": [
      "'self'",
      "data:",
      "blob:",
      ...OSM_TILES,
      "https://www.gstatic.com",
      "https://www.google.com",
    ],
    "font-src": ["'self'", "data:"],
    "connect-src": ["'self'", ...FIREBASE_AUTH, ...(dev ? ["ws:", "wss:"] : [])],
    "frame-src": [
      "https://www.google.com",
      "https://recaptcha.google.com",
      "https://*.firebaseapp.com",
    ],
    "worker-src": ["'self'"],
    "manifest-src": ["'self'"],
    "media-src": ["'self'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  return Object.entries(directives)
    .map(([k, v]) => `${k} ${v.join(" ")}`)
    .join("; ");
}

/** Headers for every response (pages, API, static files). */
export function staticSecurityHeaders(opts: { production: boolean }) {
  const h: { key: string; value: string }[] = [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "X-Frame-Options", value: "DENY" },
    {
      key: "Permissions-Policy",
      value: "geolocation=(self), camera=(), microphone=(), payment=(), usb=(), serial=()",
    },
    // Lets wa.me / upi:// / maps links open normally while isolating our window from openers.
    { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
    { key: "X-DNS-Prefetch-Control", value: "off" },
  ];
  if (opts.production) {
    h.push({ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" });
  }
  return h;
}

/** Fresh random nonce (Web Crypto: works in the proxy and in Node). */
export function makeNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
