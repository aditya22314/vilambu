"use client";

import { useTransition } from "react";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { claimShiftAction } from "@/server/actions/worker";

/** "I'm in" / "Join waitlist". The action refreshes the page, which then shows the booked state. */
export function ClaimButton({
  roleId,
  label,
  variant,
}: {
  roleId: string;
  label: string;
  variant: "default" | "outline";
}) {
  const t = useTranslations();
  const [pending, start] = useTransition();
  return (
    <Button
      size="lg"
      variant={variant}
      className="w-full"
      disabled={pending}
      aria-busy={pending || undefined}
      onClick={() =>
        start(async () => {
          const r = await claimShiftAction({ roleId });
          if (!r.ok) {
            toast.error(t(`errors.${r.error}`));
            return;
          }
          if (r.data.status === "WAITLISTED") {
            toast.success(t("shift.waitlistToast", { position: r.data.waitlistPosition ?? 1 }));
          } else {
            toast.success(t("shift.bookedToast"));
          }
        })
      }
    >
      {pending && <Loader2 className="animate-spin" aria-hidden />}
      {label}
    </Button>
  );
}
