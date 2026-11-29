import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { LogoMark } from "@/components/brand/logo";
import { PhoneLogin } from "@/components/auth/phone-login";
import { getCurrentUser } from "@/server/auth/session";
import { config } from "@/server/config";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("login");
  return { title: t("title") };
}

function safeNext(next: string | undefined) {
  return next && next.startsWith("/") && !next.startsWith("//") ? next : "/me";
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const next = safeNext((await searchParams).next);
  if (await getCurrentUser()) redirect(next);
  const t = await getTranslations("login");
  const title = next.startsWith("/s/")
    ? t("titleForShift")
    : next.startsWith("/c")
      ? t("titleForCaterer")
      : t("title");
  return (
    <div className="mx-auto max-w-sm space-y-6 pt-4">
      <div className="space-y-3 text-center">
        <LogoMark className="mx-auto size-14" />
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="text-muted-foreground text-[0.98rem]">{t("subtitle")}</p>
      </div>
      {/* Auth UI is isolated in <PhoneLogin>; the integration agent swaps the provider only. */}
      <PhoneLogin next={next} mode={config.devAuthBypass ? "dev" : "firebase"} />
      <p className="text-muted-foreground text-center text-sm">
        {t.rich("agree", {
          terms: (c) => (
            <Link href="/terms" className="text-foreground underline underline-offset-4">
              {c}
            </Link>
          ),
          privacy: (c) => (
            <Link href="/privacy" className="text-foreground underline underline-offset-4">
              {c}
            </Link>
          ),
        })}
      </p>
    </div>
  );
}
