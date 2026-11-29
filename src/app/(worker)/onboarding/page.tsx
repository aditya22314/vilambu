import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireUserOrRedirect } from "@/server/auth/session";
import { OnboardingForm } from "./onboarding-form";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("onboarding");
  return { title: t("title") };
}

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/me";
  const user = await requireUserOrRedirect(`/onboarding?next=${encodeURIComponent(safeNext)}`);
  if (user.worker) redirect(safeNext);
  const t = await getTranslations("onboarding");
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <p className="text-muted-foreground text-[0.98rem]">{t("subtitle")}</p>
      </div>
      <OnboardingForm next={safeNext} defaultName={user.name ?? ""} />
    </div>
  );
}
