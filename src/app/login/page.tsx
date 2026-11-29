import { getTranslations } from "next-intl/server";
import { config } from "@/server/config";
import { DevLoginForm } from "./dev-login-form";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const t = await getTranslations("login");
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/me";
  return (
    <main className="space-y-4">
      <h1 className="text-xl font-semibold">{t("title")}</h1>
      {config.devAuthBypass ? (
        <DevLoginForm next={safeNext} />
      ) : (
        // TODO(integration agent): Firebase Phone Auth (invisible reCAPTCHA) → POST { idToken }.
        <p className="text-muted-foreground text-sm">Firebase login not wired yet.</p>
      )}
    </main>
  );
}
