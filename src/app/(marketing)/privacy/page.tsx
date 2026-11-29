import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { config } from "@/server/config";
import { LegalPage } from "../_components/legal-page";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("legal");
  return { title: t("privacyTitle") };
}

export default async function PrivacyPage() {
  const t = await getTranslations("legal");
  const keys = ["Collect", "Location", "Share", "Score", "Notify", "Delete", "Age"] as const;
  return (
    <LegalPage
      title={t("privacyTitle")}
      intro={t("privacyIntro")}
      sections={[
        ...keys.map((k) => ({ title: t(`privacy${k}Title`), body: t(`privacy${k}`) })),
        {
          title: t("privacyContactTitle"),
          body: t("privacyContact", { phone: config.supportWhatsapp || "—" }),
        },
      ]}
    />
  );
}
