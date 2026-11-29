import { APP_TIME_ZONE } from "@/lib/time";
import { cn } from "@/lib/utils";

/** Calendar-style date block: weekday / day / month in IST. */
export function DateTile({
  date,
  locale,
  className,
  tone = "light",
}: {
  date: Date | string;
  locale: string;
  className?: string;
  tone?: "light" | "dark";
}) {
  const d = new Date(date);
  const loc = locale === "ml" ? "ml-IN" : "en-IN";
  const part = (o: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(loc, { timeZone: APP_TIME_ZONE, ...o }).format(d);
  return (
    <div
      className={cn(
        "flex w-16 shrink-0 flex-col items-center overflow-hidden rounded-xl border text-center leading-none",
        tone === "light" ? "bg-card border-border" : "border-white/15 bg-white/10 text-white",
        className,
      )}
    >
      <span
        className={cn(
          "w-full py-1 text-[0.7rem] font-bold tracking-wide uppercase",
          tone === "light" ? "bg-leaf-deep text-primary-foreground" : "bg-white/15",
        )}
      >
        {part({ weekday: "short" })}
      </span>
      <span className="font-display tabular pt-1.5 text-2xl font-bold">
        {part({ day: "numeric" })}
      </span>
      <span className="pb-1.5 text-xs font-semibold">{part({ month: "short" })}</span>
    </div>
  );
}
