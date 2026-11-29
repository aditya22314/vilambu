"use client";

import { useTransition } from "react";
import { useTranslations } from "next-intl";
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
export function CheckInButton({ claimId, label }: { claimId: string; label: string }) {
  const t = useTranslations();
  const [pending, start] = useTransition();
  return (
    <Button
      className="w-full"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const pos = await getPosition();
          const r = await checkInAction({
            claimId,
            lat: pos?.coords.latitude ?? null,
            lng: pos?.coords.longitude ?? null,
            accuracyM: pos?.coords.accuracy ?? null,
          });
          if (!r.ok) toast.error(t(`errors.${r.error}`));
          else toast.success(t(r.data.flagged ? "me.checkedInFlagged" : "me.checkedIn"));
        })
      }
    >
      {label}
    </Button>
  );
}
