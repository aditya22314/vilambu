"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Ban } from "lucide-react";
import { ActionButton } from "@/components/action-button";
import { cancelEventAction } from "@/server/actions/caterer";

export function CancelEventButton({ eventId, title }: { eventId: string; title: string }) {
  const t = useTranslations("eventForm");
  const router = useRouter();
  return (
    <ActionButton
      variant="danger"
      action={cancelEventAction.bind(null, { eventId })}
      successMessage={t("cancelledToast")}
      onSuccess={() => router.push(`/c/events/${eventId}`)}
      confirm={{
        title: t("cancelEventTitle", { title }),
        description: t("dangerBody"),
        confirmLabel: t("cancelEventConfirm"),
        destructive: true,
      }}
    >
      <Ban aria-hidden />
      {t("cancelEvent")}
    </ActionButton>
  );
}
