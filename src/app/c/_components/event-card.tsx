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

export function EventCard({ e, locale, now }: { e: EventSummary; locale: string; now: number }) {
  const t = useTranslations("caterer");
  const full = e.fillPct >= 100;
  const liveNow =
    e.status !== "CANCELLED" && now >= e.reportAt.getTime() && now <= e.endAt.getTime();
  return (
    <Link
      href={`/c/events/${e.id}`}
      className={cn(
        "bg-card hover:border-primary/40 group flex flex-col gap-3 rounded-2xl border p-4 shadow-[var(--shadow-card)] transition-[border-color,box-shadow] hover:shadow-[var(--shadow-lift)]",
        liveNow && "border-primary/50 ring-primary/15 ring-2",
      )}
    >
      {liveNow && (
        <span className="text-primary -mb-1 inline-flex items-center gap-2 text-sm font-bold">
          <span className="relative flex size-2.5" aria-hidden>
            <span className="bg-primary absolute inline-flex size-full animate-ping rounded-full opacity-60" />
            <span className="bg-primary relative inline-flex size-2.5 rounded-full" />
          </span>
          {t("liveNow")}
        </span>
      )}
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
          <p className="text-muted-foreground flex items-start gap-1 text-sm">
            <MapPin className="mt-[0.2em] size-3.5 shrink-0" aria-hidden />
            <span className="line-clamp-2 min-w-0">{e.venueName}</span>
          </p>
          <p className="text-muted-foreground tabular flex items-center gap-1 text-sm whitespace-nowrap">
            <Clock className="size-3.5 shrink-0" aria-hidden />
            {formatTime(e.reportAt, locale)} – {formatTime(e.endAt, locale)}
          </p>
        </div>
      </div>
      <div>
        <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-2 text-sm font-semibold">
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
