import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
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
