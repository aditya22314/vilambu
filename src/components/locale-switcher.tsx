"use client";

import { useLocale, useTranslations } from "next-intl";
import { useTransition } from "react";
import { Languages } from "lucide-react";
import { cn } from "@/lib/utils";
import { setLocaleAction } from "@/server/actions/auth";

/** ml ⇄ en toggle. Shows the language you'd switch TO, in that language. */
export function LocaleSwitcher({ className }: { className?: string }) {
  const locale = useLocale();
  const t = useTranslations("common");
  const [pending, start] = useTransition();
  const next = locale === "ml" ? "en" : "ml";
  return (
    <button
      type="button"
      lang={next}
      className={cn(
        "border-input bg-card hover:bg-accent inline-flex h-11 items-center gap-1.5 rounded-full border px-3.5 text-sm font-semibold transition-colors disabled:opacity-60",
        className,
      )}
      disabled={pending}
      aria-label={`${t("language")}: ${next === "en" ? "English" : "മലയാളം"}`}
      onClick={() => start(() => setLocaleAction(next).then(() => undefined))}
    >
      <Languages className="text-primary size-4" aria-hidden />
      {/* "മലയാളം" in the display face: on English pages that is the only Malayalam body text, and
          Anek's Malayalam subset is already loaded for the logo, so Noto Malayalam (~89 KB) isn't. */}
      <span className={next === "ml" ? "font-display" : undefined}>
        {next === "en" ? t("switchToEnglish") : t("switchToMalayalam")}
      </span>
    </button>
  );
}
