import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";
import { DateTile } from "@/components/date-tile";
import { StatusChip } from "@/components/status-chip";
import { claimChip } from "@/lib/claim-ui";
import { formatTime } from "@/lib/time";
import { cn } from "@/lib/utils";

export interface ShiftItem {
  id: string;
  status: string;
  reconfirmDeadline: Date | null;
  checkInFlagged: boolean;
  role: { name: string; payPerHead: number };
  event: {
    title: string;
    venueName: string;
    reportAt: Date;
    endAt: Date;
    status: string;
    caterer: { name: string };
  };
}

export function ShiftListItem({
  claim,
  locale,
  now,
  muted,
}: {
  claim: ShiftItem;
  locale: string;
  now: number;
  muted?: boolean;
}) {
  const t = useTranslations();
  const chip = claimChip(claim, now);
  const cancelled = claim.event.status === "CANCELLED";
  return (
    <Link
      href={`/me/claims/${claim.id}`}
      className={cn(
        "bg-card hover:border-primary/40 flex items-center gap-3 rounded-2xl border p-3 shadow-[var(--shadow-card)] transition-colors",
        chip === "NEEDS_RECONFIRM" && "border-attn/50 ring-attn/20 ring-2",
        muted && "bg-card/70 shadow-none",
      )}
    >
      <DateTile date={claim.event.reportAt} locale={locale} />
      <div className="min-w-0 flex-1 space-y-1">
        <p className="line-clamp-2 leading-snug font-semibold">{claim.event.title}</p>
        <p className="text-muted-foreground truncate text-sm">
          {claim.event.caterer.name} · {claim.role.name} · ₹{claim.role.payPerHead}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {cancelled ? (
            <StatusChip status="CANCELLED" eventCancelled size="sm" />
          ) : (
            <StatusChip
              status={chip}
              size="sm"
              label={
                chip === "NEEDS_RECONFIRM" && claim.reconfirmDeadline
                  ? t("me.confirmBy", { time: formatTime(claim.reconfirmDeadline, locale) })
                  : undefined
              }
            />
          )}
          <span className="text-muted-foreground tabular text-xs font-semibold whitespace-nowrap">
            {formatTime(claim.event.reportAt, locale)}–{formatTime(claim.event.endAt, locale)}
          </span>
        </div>
      </div>
      <ChevronRight className="text-muted-foreground size-5 shrink-0" aria-hidden />
    </Link>
  );
}
