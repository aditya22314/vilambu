import Link from "next/link";
import { useTranslations } from "next-intl";
import { Clock, MapPin } from "lucide-react";
import { DateTile } from "@/components/date-tile";
import { FillMeter } from "@/components/fill-meter";
import { StatusChip } from "@/components/status-chip";
import { formatTime } from "@/lib/time";
import { cn } from "@/lib/utils";

export interface EventSummary {
  id: string;
  title: string;
  venueName: string;
  reportAt: Date;
  endAt: Date;
  status: "OPEN" | "CLOSED" | "CANCELLED" | "COMPLETED";
  total: number;
  filled: number;
  waitlisted: number;
  fillPct: number;
}

export function EventCard({ e, locale }: { e: EventSummary; locale: string }) {
  const t = useTranslations("caterer");
  const full = e.fillPct >= 100;
  return (
    <Link
      href={`/c/events/${e.id}`}
      className="bg-card hover:border-primary/40 group flex flex-col gap-3 rounded-2xl border p-4 shadow-[var(--shadow-card)] transition-[border-color,box-shadow] hover:shadow-[var(--shadow-lift)]"
    >
      <div className="flex gap-3">
        <DateTile date={e.reportAt} locale={locale} />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="line-clamp-2 text-[1.05rem] font-semibold group-hover:underline">
              {e.title}
            </h3>
            {e.status !== "OPEN" && (
              <StatusChip status={e.status} size="sm" eventCancelled={e.status === "CANCELLED"} />
            )}
          </div>
          <p className="text-muted-foreground flex items-center gap-1 truncate text-sm">
            <MapPin className="size-3.5 shrink-0" aria-hidden />
            <span className="truncate">{e.venueName}</span>
          </p>
          <p className="text-muted-foreground tabular flex items-center gap-1 text-sm">
            <Clock className="size-3.5 shrink-0" aria-hidden />
            {formatTime(e.reportAt, locale)} – {formatTime(e.endAt, locale)}
          </p>
        </div>
      </div>
      <div>
        <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm font-semibold">
          <span className="tabular">{t("filled", { filled: e.filled, total: e.total })}</span>
          <span className="flex items-center gap-2">
            {e.waitlisted > 0 && (
              <span className="text-wait">{t("waiting", { count: e.waitlisted })}</span>
            )}
            <span
              className={cn(
                "tabular font-display text-lg leading-none",
                full ? "text-turmeric-ink" : "text-primary",
              )}
            >
              {e.fillPct}%
            </span>
          </span>
        </div>
        <FillMeter filled={e.filled} total={e.total} />
      </div>
    </Link>
  );
}
