"use client";

import { useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { BellRing, Share } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { enableNotifications } from "@/lib/push-client";

type Env = "ios-browser" | "unsupported" | "granted" | "default";

function detect(): Env {
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua);
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (ios && !standalone) return "ios-browser";
  if (!("Notification" in window) || !("serviceWorker" in navigator)) return "unsupported";
  return Notification.permission === "granted" ? "granted" : "default";
}

const subscribe = () => () => {};

/**
 * "Get reminders" card. UI only — the actual subscribe flow lives in src/lib/push-client.ts
 * (integration agent wires service worker + VAPID subscribe there).
 */
export function NotificationPrompt() {
  const t = useTranslations("me");
  const env = useSyncExternalStore(subscribe, detect, () => "default" as Env);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  if (done || env === "granted" || env === "unsupported") return null;
  return (
    <section className="border-turmeric/60 bg-turmeric/12 rounded-2xl border p-4">
      <div className="flex gap-3">
        <span className="bg-turmeric text-turmeric-ink inline-flex size-10 shrink-0 items-center justify-center rounded-full">
          <BellRing className="size-5" aria-hidden />
        </span>
        <div className="space-y-1">
          <h2 className="text-base font-semibold">{t("notificationsTitle")}</h2>
          <p className="text-[0.95rem]">{t("notificationsBody")}</p>
        </div>
      </div>
      {env === "ios-browser" ? (
        <p className="bg-card mt-3 flex gap-2 rounded-xl p-3 text-sm">
          <Share className="text-primary mt-0.5 size-4 shrink-0" aria-hidden />
          {t("iosHint")}
        </p>
      ) : (
        <Button
          variant="turmeric"
          className="mt-3 w-full"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const r = await enableNotifications().catch(() => "error" as const);
            setBusy(false);
            if (r === "enabled") {
              toast.success(t("notificationsOn"));
              setDone(true);
            } else if (r === "denied") toast.error(t("notificationsDenied"));
            else if (r === "not-wired") toast.info(t("notificationsSoon"));
            else toast.error(t("notificationsError"));
          }}
        >
          <BellRing aria-hidden />
          {t("enableNotifications")}
        </Button>
      )}
    </section>
  );
}
