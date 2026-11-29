import { getTranslations } from "next-intl/server";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { AccountLink } from "@/components/shell/account-link";
import { NavTabs, type NavTab } from "@/components/shell/nav-tabs";
import { SiteShell } from "@/components/shell/site-shell";
import { ClientMessages } from "@/components/client-messages";
import { getCurrentUser } from "@/server/auth/session";

/** Caterer dashboard: wide layout (works on desktop), tabs under the header. */
export default async function CatererLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const t = await getTranslations("nav");
  const tabs: NavTab[] =
    user && user.memberships.length > 0
      ? [
          { href: "/c", label: t("events"), icon: "events", exact: true, match: ["/c/events"] },
          { href: "/c/settings", label: t("settings"), icon: "settings" },
          ...(user.isAdmin
            ? [{ href: "/admin", label: t("admin"), icon: "admin" } satisfies NavTab]
            : []),
        ]
      : [];
  return (
    <SiteShell
      width="wide"
      homeHref={user?.memberships.length ? "/c" : "/"}
      headerRight={
        <>
          <LocaleSwitcher />
          {user?.worker && <AccountLink loggedIn />}
        </>
      }
      subNav={tabs.length ? <NavTabs tabs={tabs} /> : undefined}
    >
      <ClientMessages namespaces={["caterer", "eventForm", "roster", "settings", "shift"]}>
        {children}
      </ClientMessages>
    </SiteShell>
  );
}
