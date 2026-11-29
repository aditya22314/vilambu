import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireUserOrRedirect } from "@/server/auth/session";
import { OnboardingForm } from "./onboarding-form";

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
    <main className="space-y-4">
      <h1 className="text-xl font-semibold">{t("title")}</h1>
      <OnboardingForm next={safeNext} defaultName={user.name ?? ""} />
    </main>
  );
}
