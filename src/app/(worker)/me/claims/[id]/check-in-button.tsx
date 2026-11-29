"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Loader2, MapPinCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { checkInAction } from "@/server/actions/worker";

function getPosition(): Promise<GeolocationPosition | null> {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) return resolve(null);
    navigator.geolocation.getCurrentPosition(resolve, () => resolve(null), {
      enableHighAccuracy: true,
      timeout: 15_000,
      maximumAge: 60_000,
    });
  });
}

/** "I've arrived": GPS if allowed; denied/unavailable still checks in (flagged for supervisor). */
export function CheckInButton({ claimId }: { claimId: string }) {
  const t = useTranslations();
  const [pending, start] = useTransition();
  const [phase, setPhase] = useState<"idle" | "locating" | "sending">("idle");
  return (
    <Button
      size="xl"
      className="w-full"
      disabled={pending}
      aria-busy={pending || undefined}
      onClick={() =>
        start(async () => {
          setPhase("locating");
          const pos = await getPosition();
          setPhase("sending");
          const r = await checkInAction({
            claimId,
            lat: pos?.coords.latitude ?? null,
            lng: pos?.coords.longitude ?? null,
            accuracyM: pos?.coords.accuracy ?? null,
          });
          setPhase("idle");
          if (!r.ok) toast.error(t(`errors.${r.error}`));
          else toast.success(t(r.data.flagged ? "claim.flaggedToast" : "claim.arrivedToast"));
        })
      }
    >
      {pending ? <Loader2 className="animate-spin" aria-hidden /> : <MapPinCheck aria-hidden />}
      {phase === "locating" ? t("claim.locating") : t("me.arrived")}
    </Button>
  );
}
