import type { Metadata, Viewport } from "next";
import { getLocale } from "next-intl/server";
import { Toaster } from "@/components/ui/sonner";
import { ClientMessages } from "@/components/client-messages";
import { SwRegister } from "@/components/sw-register";
// Self-hosted fonts (no Google Fonts at runtime). Subsets load only for glyphs on the page.
import "@fontsource-variable/figtree/wght.css";
import "@fontsource-variable/noto-sans-malayalam/wght.css";
import "@fontsource-variable/anek-malayalam/wght.css";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Vilambu — വിളമ്പ്", template: "%s · Vilambu" },
  description: "Fill your catering crew from one WhatsApp link.",
  applicationName: "Vilambu",
  appleWebApp: { capable: true, title: "Vilambu", statusBarStyle: "default" },
  formatDetection: { telephone: false },
  icons: { apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#fbf8f1",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale} className="h-full antialiased">
      <body className="min-h-full">
        <ClientMessages namespaces={[]}>
          {children}
          <Toaster position="top-center" richColors={false} closeButton />
        </ClientMessages>
        <SwRegister />
      </body>
    </html>
  );
}
