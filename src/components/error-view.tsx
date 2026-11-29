"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { RotateCcw, TriangleAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Body of every error.tsx boundary. */
export function ErrorView({ error, retry }: { error: unknown; retry: () => void }) {
  const t = useTranslations();
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className="mx-auto flex max-w-md flex-col items-center py-14 text-center" role="alert">
      <span className="bg-bad-soft text-bad mb-4 inline-flex size-16 items-center justify-center rounded-full">
        <TriangleAlert className="size-8" aria-hidden />
      </span>
      <h1 className="text-2xl font-semibold">{t("pages.errorTitle")}</h1>
      <p className="text-muted-foreground mt-2">{t("pages.errorBody")}</p>
      <Button size="lg" className="mt-6" onClick={() => retry()}>
        <RotateCcw aria-hidden />
        {t("common.retry")}
      </Button>
    </div>
  );
}
