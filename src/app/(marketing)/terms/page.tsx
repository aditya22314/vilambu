import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { LegalPage } from "../_components/legal-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("legal");
  return { title: t("termsTitle") };
}

export default async function TermsPage() {
  const t = await getTranslations("legal");
  const keys = [
    "What",
    "Employer",
    "Staff",
    "Caterer",
    "Billing",
    "Misuse",
    "Liability",
    "Changes",
  ] as const;
  return (
    <LegalPage
      title={t("termsTitle")}
      intro={t("termsIntro")}
      sections={keys.map((k) => ({ title: t(`terms${k}Title`), body: t(`terms${k}`) }))}
    />
  );
}
