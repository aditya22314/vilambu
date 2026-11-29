"use client";

import { useTranslations } from "next-intl";
import { PauseCircle, PlayCircle } from "lucide-react";
import { ActionButton } from "@/components/action-button";
import { setEventClaimsOpenAction } from "@/server/actions/caterer";

export function PauseResumeButton({ eventId, open }: { eventId: string; open: boolean }) {
  const t = useTranslations("roster");
  return (
    <ActionButton
      variant="outline"
      action={setEventClaimsOpenAction.bind(null, { eventId, open: !open })}
      successMessage={open ? t("pausedToast") : t("resumedToast")}
    >
      {open ? <PauseCircle aria-hidden /> : <PlayCircle aria-hidden />}
      {open ? t("pause") : t("resume")}
    </ActionButton>
  );
}
