import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { staticSecurityHeaders } from "./src/lib/security-headers";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // CSP (with a per-request nonce) is set in src/proxy.ts; everything static is set here.
  async headers() {
    const production = process.env.NODE_ENV === "production";
    return [
      { source: "/:path*", headers: staticSecurityHeaders({ production }) },
      {
        source: "/api/:path*",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
      {
        // The service worker must never be served stale, and gets its own tight CSP.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
  // Cache Components is intentionally OFF: almost every screen is per-user (session cookie +
  // locale cookie). Re-evaluate later for the marketing page / shift page static shell.
  serverExternalPackages: ["firebase-admin", "web-push", "@prisma/adapter-pg", "pg"],
  experimental: {
    // Inline the (small, Tailwind) CSS into the HTML: on a WhatsApp-opened shift page over slow
    // 3G this removes one render-blocking round trip (~2 s at 2G/3G latencies). See
    // docs/RESPONSIVE_REVIEW.md for the before/after numbers.
    inlineCss: true,
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default withNextIntl(nextConfig);
