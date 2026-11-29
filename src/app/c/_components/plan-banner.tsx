import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowRight } from "lucide-react";
import { StatusChip } from "@/components/status-chip";
import { formatDate } from "@/lib/time";
import { cn } from "@/lib/utils";

export interface PlanInfo {
  status: "TRIAL" | "ACTIVE" | "EXPIRED";
  daysLeft: number;
  trialEndsAt: Date;
  paidUntil: Date | null;
}

/** Trial / active / expired banner on the caterer dashboard. */
export function PlanBanner({
  plan,
  locale,
  billingHref,
  isOwner,
}: {
  plan: PlanInfo;
  locale: string;
  billingHref: string;
  isOwner: boolean;
}) {
  const t = useTranslations("caterer");
  const expired = plan.status === "EXPIRED";
  // Billing is the owner's business; a captain only needs to know if new events are blocked.
  if (!isOwner && !expired) return null;
  const soon = plan.status === "TRIAL" && plan.daysLeft <= 3;
  const text =
    plan.status === "TRIAL"
      ? t("trialDaysLeft", { days: plan.daysLeft })
      : plan.status === "ACTIVE" && plan.paidUntil
        ? t("activeUntil", { date: formatDate(plan.paidUntil, locale) })
        : isOwner
          ? t("planExpired")
          : t("planExpiredSupervisor");
  return (
    <div
      className={cn(
        "flex flex-col gap-2 rounded-2xl border p-3 pl-4 sm:flex-row sm:items-center sm:gap-3",
        expired
          ? "border-bad/30 bg-bad-soft"
          : soon
            ? "border-turmeric bg-turmeric/15"
            : "bg-card border-border",
      )}
      role={expired ? "alert" : undefined}
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
        <StatusChip status={plan.status} />
        <p className={cn("min-w-0 text-[0.95rem] font-medium", expired && "text-bad")}>{text}</p>
      </div>
      {isOwner && plan.status !== "ACTIVE" && (
        <Link
          href={billingHref}
          className={cn(
            "inline-flex h-11 w-fit items-center gap-1 rounded-xl px-3 text-sm font-bold max-sm:-ml-3",
            expired ? "bg-destructive text-white" : "text-primary hover:bg-accent",
          )}
        >
          {expired ? t("payNow") : t("viewPlan")}
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      )}
    </div>
  );
}
