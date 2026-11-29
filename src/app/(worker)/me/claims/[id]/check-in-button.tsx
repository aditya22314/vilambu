"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Loader2, MapPinCheck, RotateCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { callAction } from "@/lib/call-action";
import { formatDistance } from "@/lib/format";
import { checkInAction } from "@/server/actions/worker";

type Fix = { pos: GeolocationPosition } | { denied: boolean };

function getPosition(): Promise<Fix> {
  return new Promise((resolve) => {
    if (!("geolocation" in navigator)) return resolve({ denied: false });
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ pos }),
      (err) => resolve({ denied: err.code === err.PERMISSION_DENIED }),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );
  });
}

/**
 * "I've arrived": GPS if allowed; denied/unavailable still checks in (flagged for supervisor).
 * The toast says *why* it was flagged and what to do (turn location on / tap again at the gate).
 * `retry` re-sends a flagged check-in with a fresh GPS fix.
 */
export function CheckInButton({ claimId, retry = false }: { claimId: string; retry?: boolean }) {
  const t = useTranslations();
  const [pending, start] = useTransition();
  const [phase, setPhase] = useState<"idle" | "locating" | "sending">("idle");
  return (
    <Button
      size={retry ? "lg" : "xl"}
      variant={retry ? "outline" : "default"}
      className="w-full"
      disabled={pending}
      aria-busy={pending || undefined}
      onClick={() =>
        start(async () => {
          setPhase("locating");
          const fix = await getPosition();
          const pos = "pos" in fix ? fix.pos : null;
          setPhase("sending");
          const r = await callAction(() =>
            checkInAction({
              claimId,
              lat: pos?.coords.latitude ?? null,
              lng: pos?.coords.longitude ?? null,
              accuracyM: pos?.coords.accuracy ?? null,
            }),
          );
          setPhase("idle");
          if (!r.ok) return void toast.error(t(`errors.${r.error}`));
          if (!r.data.flagged) return void toast.success(t("claim.arrivedToast"));
          const msg =
            r.data.distanceM != null
              ? t("claim.flaggedFarToast", { distance: formatDistance(r.data.distanceM) })
              : "denied" in fix && fix.denied
                ? t("claim.flaggedDeniedToast")
                : t("claim.flaggedToast");
          toast.warning(msg, { duration: 10_000 });
        })
      }
    >
      {pending ? (
        <Loader2 className="animate-spin" aria-hidden />
      ) : retry ? (
        <RotateCw aria-hidden />
      ) : (
        <MapPinCheck aria-hidden />
      )}
      {phase === "locating"
        ? t("claim.locating")
        : retry
          ? t("claim.retryButton")
          : t("me.arrived")}
    </Button>
  );
}
