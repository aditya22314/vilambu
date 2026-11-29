"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { callAction } from "@/lib/call-action";
import { clearIntent, readIntent, saveIntent } from "@/lib/claim-intent";
import { claimShiftAction } from "@/server/actions/worker";

/** Books a role with toasts. A lost response that actually succeeded shows as booked after refresh. */
function useClaim() {
  const t = useTranslations();
  const router = useRouter();
  const [pending, start] = useTransition();
  const run = (roleId: string) =>
    start(async () => {
      const r = await callAction(() => claimShiftAction({ roleId }));
      if (!r.ok) {
        if (r.error === "ALREADY_CLAIMED") {
          // e.g. the first tap went through but the reply was lost on a slow network
          toast.info(t("errors.ALREADY_CLAIMED"));
          router.refresh();
          return;
        }
        toast.error(t(`errors.${r.error}`), { duration: r.error === "NETWORK" ? 8000 : 5000 });
        return;
      }
      if (r.data.status === "WAITLISTED") {
        toast.success(t("shift.waitlistToast", { position: r.data.waitlistPosition ?? 1 }));
      } else {
        toast.success(t("shift.bookedToast"));
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  return { pending, run };
}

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
  const { pending, run } = useClaim();
  return (
    <Button
      size="lg"
      variant={variant}
      className="w-full"
      disabled={pending}
      aria-busy={pending || undefined}
      onClick={() => run(roleId)}
    >
      {pending && <Loader2 className="animate-spin" aria-hidden />}
      {label}
    </Button>
  );
}

/**
 * Logged-out / not-onboarded CTA. Remembers the tapped role so the shift page can finish the
 * booking after login and onboarding (see ResumeClaim) — no need to find the role again.
 */
export function IntentLink({
  href,
  code,
  roleId,
  waitlist,
  className,
  children,
}: {
  href: string;
  code: string;
  roleId: string;
  waitlist: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Link href={href} className={className} onClick={() => saveIntent({ code, roleId, waitlist })}>
      {children}
    </Link>
  );
}

/**
 * Back on the shift page after login/onboarding: book the role the worker already tapped.
 * Only runs for an intent saved by a real tap in this browser in the last 30 minutes. If the
 * role filled up meanwhile and they had tapped "I'm in", it does NOT silently waitlist them —
 * it points them at the role instead.
 */
export function ResumeClaim({
  code,
  roles,
}: {
  code: string;
  roles: { id: string; name: string; isFull: boolean }[];
}) {
  const t = useTranslations();
  const { pending, run } = useClaim();
  const [roleName, setRoleName] = useState<string | null>(null);
  const done = useRef(false);

  useEffect(() => {
    if (done.current) return;
    done.current = true;
    const intent = readIntent(code);
    if (!intent) return;
    clearIntent();
    const role = roles.find((r) => r.id === intent.roleId);
    if (!role) return;
    if (role.isFull && !intent.waitlist) {
      toast.info(t("shift.filledWhileAway", { role: role.name }), { duration: 8000 });
      document.getElementById(`role-${role.id}`)?.scrollIntoView({ block: "center" });
      return;
    }
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot, after reading localStorage
    setRoleName(role.name);
    run(role.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on mount
  }, []);

  if (!pending || !roleName) return null;
  return (
    <div
      role="status"
      className="bg-foreground/40 fixed inset-0 z-50 flex items-center justify-center p-6"
    >
      <p className="bg-card flex items-center gap-3 rounded-2xl px-5 py-4 text-lg font-semibold shadow-lg">
        <Loader2 className="text-primary size-6 animate-spin" aria-hidden />
        {t("shift.bookingRole", { role: roleName })}
      </p>
    </div>
  );
}
