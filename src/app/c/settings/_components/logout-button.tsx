"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { LogOut } from "lucide-react";
import { ActionButton } from "@/components/action-button";
import { logoutAction } from "@/server/actions/auth";
import { forgetPushSubscription } from "@/lib/push-client";

export function LogoutButton() {
  const t = useTranslations("common");
  const router = useRouter();
  return (
    <ActionButton
      variant="ghost"
      action={async () => {
        await forgetPushSubscription();
        return logoutAction();
      }}
      onSuccess={() => router.push("/")}
    >
      <LogOut aria-hidden />
      {t("logout")}
    </ActionButton>
  );
}
