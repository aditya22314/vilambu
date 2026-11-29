"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { LogOut, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ActionButton } from "@/components/action-button";
import { logoutAction } from "@/server/actions/auth";
import { forgetPushSubscription } from "@/lib/push-client";
import { deleteAccountAction } from "@/server/actions/worker";

export function AccountActions() {
  const t = useTranslations();
  const router = useRouter();
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      <ActionButton
        variant="outline"
        action={async () => {
          await forgetPushSubscription();
          return logoutAction();
        }}
        onSuccess={() => router.push("/")}
      >
        <LogOut aria-hidden />
        {t("common.logout")}
      </ActionButton>
      <ActionButton
        variant="danger"
        action={deleteAccountAction}
        confirm={{
          title: t("me.deleteTitle"),
          description: t("me.deleteConfirm"),
          confirmLabel: t("me.deleteConfirmButton"),
          destructive: true,
        }}
        onSuccess={() => {
          toast.success(t("me.deletedToast"));
          router.push("/");
        }}
      >
        <Trash2 aria-hidden />
        {t("me.deleteAccount")}
      </ActionButton>
    </div>
  );
}
