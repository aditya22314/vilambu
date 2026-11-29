"use client";

import { useTranslations } from "next-intl";
import { PauseCircle, PlayCircle } from "lucide-react";
import { toast } from "sonner";
import { ActionButton } from "@/components/action-button";
import { callAction } from "@/lib/call-action";
import { setEventClaimsOpenAction } from "@/server/actions/caterer";

/** Pause/resume bookings. No confirm (nothing is lost); the toast offers a one-tap Undo. */
export function PauseResumeButton({ eventId, open }: { eventId: string; open: boolean }) {
  const t = useTranslations();
  return (
    <ActionButton
      variant="outline"
      action={setEventClaimsOpenAction.bind(null, { eventId, open: !open })}
      onSuccess={() =>
        toast.success(open ? t("roster.pausedToast") : t("roster.resumedToast"), {
          duration: 8000,
          action: {
            label: t("common.undo"),
            onClick: async () => {
              const r = await callAction(() => setEventClaimsOpenAction({ eventId, open }));
              if (!r.ok) toast.error(t(`errors.${r.error}`));
            },
          },
        })
      }
    >
      {open ? <PauseCircle aria-hidden /> : <PlayCircle aria-hidden />}
      {open ? t("roster.pause") : t("roster.resume")}
    </ActionButton>
  );
}
