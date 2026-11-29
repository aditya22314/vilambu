import { getTranslations } from "next-intl/server";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { NavTabs } from "@/components/shell/nav-tabs";
import { SiteShell } from "@/components/shell/site-shell";
import { ClientMessages } from "@/components/client-messages";
import { getCurrentUser } from "@/server/auth/session";

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  const t = await getTranslations("nav");
  return (
    <SiteShell
      width="wide"
      homeHref="/admin"
      headerRight={<LocaleSwitcher />}
      subNav={
        user?.isAdmin ? (
          <NavTabs
            tabs={[
              { href: "/admin", label: t("admin"), icon: "admin" },
              ...(user.memberships.length
                ? [{ href: "/c", label: t("dashboard"), icon: "events" as const }]
                : []),
            ]}
          />
        ) : undefined
      }
    >
      <ClientMessages namespaces={["admin"]}>{children}</ClientMessages>
    </SiteShell>
  );
}
