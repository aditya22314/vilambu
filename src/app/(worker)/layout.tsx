import { LocaleSwitcher } from "@/components/locale-switcher";
import { AccountLink } from "@/components/shell/account-link";
import { SiteShell } from "@/components/shell/site-shell";
import { ClientMessages } from "@/components/client-messages";
import { getCurrentUser } from "@/server/auth/session";

/** Worker-facing screens: narrow, phone-first column. */
export default async function WorkerLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  return (
    <SiteShell
      width="narrow"
      homeHref={user ? "/me" : "/"}
      headerRight={
        <>
          <LocaleSwitcher />
          {user && <AccountLink loggedIn />}
        </>
      }
    >
      <ClientMessages namespaces={["shift", "login", "onboarding", "me", "claim"]}>
        {children}
      </ClientMessages>
    </SiteShell>
  );
}
