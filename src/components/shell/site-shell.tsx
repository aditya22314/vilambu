import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/brand/logo";

export const WIDTHS = {
  narrow: "max-w-lg",
  wide: "max-w-6xl",
} as const;
export type ShellWidth = keyof typeof WIDTHS;

/**
 * App chrome shared by every section: sticky header (logo · right slot), optional sub-nav,
 * main column and a small footer. Server component.
 */
export async function SiteShell({
  width = "narrow",
  homeHref = "/",
  headerRight,
  subNav,
  children,
  footer = "default",
}: {
  width?: ShellWidth;
  homeHref?: string;
  headerRight?: React.ReactNode;
  subNav?: React.ReactNode;
  children: React.ReactNode;
  footer?: "default" | "none";
}) {
  const t = await getTranslations("common");
  const w = WIDTHS[width];
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="bg-primary text-primary-foreground sr-only z-50 rounded-lg px-4 py-2 focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        {t("skipToContent")}
      </a>
      <header className="border-border/70 bg-background/92 supports-[backdrop-filter]:bg-background/80 sticky top-0 z-40 border-b backdrop-blur">
        <div className={cn("mx-auto flex h-16 items-center justify-between gap-3 px-4", w)}>
          <Link
            href={homeHref}
            className="focus-visible:ring-ring/50 rounded-lg outline-none focus-visible:ring-[3px]"
          >
            <Logo />
          </Link>
          <div className="flex items-center gap-2">{headerRight}</div>
        </div>
        {subNav && <div className={cn("mx-auto px-2", w)}>{subNav}</div>}
      </header>
      <main id="main" className={cn("mx-auto w-full flex-1 px-4 pt-5 pb-10", w)}>
        {children}
      </main>
      {footer === "default" && (
        <footer className={cn("mx-auto w-full px-4 pb-8", w)}>
          <div className="text-muted-foreground border-border/70 flex flex-col items-center gap-0.5 border-t pt-4 text-center text-sm">
            <Link
              href="/"
              className="hover:text-foreground inline-flex min-h-11 items-center underline-offset-4 hover:underline"
            >
              {t("poweredBy")}
            </Link>
            <nav className="flex gap-2">
              <Link
                className="hover:text-foreground inline-flex min-h-11 items-center px-2 underline underline-offset-4"
                href="/privacy"
              >
                {t("privacy")}
              </Link>
              <Link
                className="hover:text-foreground inline-flex min-h-11 items-center px-2 underline underline-offset-4"
                href="/terms"
              >
                {t("terms")}
              </Link>
            </nav>
          </div>
        </footer>
      )}
    </div>
  );
}
