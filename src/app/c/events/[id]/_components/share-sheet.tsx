"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { Link2, MessageCircle, Share2 } from "lucide-react";
import { CopyButton } from "@/components/copy-button";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

export interface ShareData {
  url: string;
  ml: string;
  en: string;
  waMl: string;
  waEn: string;
}

const noopSubscribe = () => () => {};

/** Share sheet: Malayalam/English message, copy, WhatsApp, native share, copy link. */
export function ShareSheet({
  share,
  defaultOpen,
  trigger,
}: {
  share: ShareData;
  defaultOpen?: boolean;
  trigger: React.ReactNode;
}) {
  const t = useTranslations("roster");
  const [open, setOpen] = useState(Boolean(defaultOpen));
  // Opened from "?share=1" after creating the event: drop the flag so a reload or Back
  // doesn't pop the sheet again.
  useEffect(() => {
    if (!defaultOpen) return;
    const u = new URL(window.location.href);
    if (u.searchParams.has("share")) {
      u.searchParams.delete("share");
      window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
    }
  }, [defaultOpen]);
  const [lang, setLang] = useState<"ml" | "en">("ml");
  const text = lang === "ml" ? share.ml : share.en;
  const wa = lang === "ml" ? share.waMl : share.waEn;
  const canNativeShare = useSyncExternalStore(
    noopSubscribe,
    () => "share" in navigator,
    () => false,
  );

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>{trigger}</SheetTrigger>
      <SheetContent side="bottom">
        <SheetHeader>
          <SheetTitle>{t("shareTitle")}</SheetTitle>
          <SheetDescription>{t("shareBody")}</SheetDescription>
        </SheetHeader>
        <div className="space-y-4 px-5 pb-5">
          <div role="tablist" className="bg-muted grid grid-cols-2 gap-1 rounded-xl p-1">
            {(["ml", "en"] as const).map((l) => (
              <button
                key={l}
                role="tab"
                type="button"
                aria-selected={lang === l}
                lang={l}
                onClick={() => setLang(l)}
                className={cn(
                  "min-h-11 rounded-lg px-2 text-sm font-semibold transition-colors",
                  lang === l ? "bg-card text-foreground shadow-xs" : "text-muted-foreground",
                )}
              >
                {l === "ml" ? t("malayalam") : t("english")}
              </button>
            ))}
          </div>
          <div
            lang={lang}
            className="max-h-[38dvh] overflow-y-auto rounded-2xl rounded-tl-sm border border-[oklch(0.86_0.05_145)] bg-[oklch(0.95_0.03_145)] p-4 text-[0.95rem] leading-relaxed whitespace-pre-wrap select-text"
          >
            {text}
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button asChild variant="whatsapp" size="lg">
              <a href={wa} target="_blank" rel="noreferrer">
                <MessageCircle aria-hidden />
                {t("openWhatsApp")}
              </a>
            </Button>
            <CopyButton
              size="lg"
              text={text}
              label={t("copyMessage")}
              toastMessage={t("messageCopied")}
            />
          </div>
          {/* The link is shown in full (it wraps) so the caterer can check it before pasting. */}
          <div className="bg-card flex flex-wrap items-center gap-2 rounded-xl border p-2 pl-3">
            <Link2 className="text-muted-foreground size-4 shrink-0" aria-hidden />
            <span className="tabular min-w-0 flex-1 basis-40 text-sm font-semibold break-all">
              {share.url}
            </span>
            <CopyButton
              className="max-[22rem]:w-full"
              variant="secondary"
              text={share.url}
              label={t("copyLink")}
              toastMessage={t("linkCopied")}
            />
          </div>
          {canNativeShare && (
            <Button
              variant="ghost"
              className="w-full"
              onClick={() => navigator.share({ text }).catch(() => undefined)}
            >
              <Share2 aria-hidden />
              {t("moreApps")}
            </Button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
