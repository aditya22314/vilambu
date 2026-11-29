"use client";

import { useLocale, useTranslations } from "next-intl";
import { useTransition } from "react";
import { setLocaleAction } from "@/server/actions/auth";

export function LocaleSwitcher() {
  const locale = useLocale();
  const t = useTranslations("common");
  const [pending, start] = useTransition();
  const next = locale === "ml" ? "en" : "ml";
  return (
    <button
      type="button"
      className="text-sm underline underline-offset-4"
      disabled={pending}
      onClick={() => start(() => setLocaleAction(next).then(() => undefined))}
    >
      {next === "en" ? t("switchToEnglish") : t("switchToMalayalam")}
    </button>
  );
}
