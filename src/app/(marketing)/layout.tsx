import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { SiteShell } from "@/components/shell/site-shell";
import { getCurrentUser } from "@/server/auth/session";

export default async function MarketingLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const t = await getTranslations("nav");
  const href = !user ? "/login?next=/c" : user.memberships.length ? "/c" : "/me";
  const label = !user ? t("login") : user.memberships.length ? t("dashboard") : t("myShifts");
  return (
    <SiteShell
      width="wide"
      headerRight={
        <>
          <LocaleSwitcher />
          <Link
            href={href}
            className="bg-primary text-primary-foreground hover:bg-leaf-deep inline-flex h-11 items-center rounded-full px-4 text-sm font-semibold max-[359px]:hidden"
          >
            {label}
          </Link>
        </>
      }
    >
      {children}
    </SiteShell>
  );
}
