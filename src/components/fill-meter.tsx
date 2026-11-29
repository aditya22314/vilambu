import { cn } from "@/lib/utils";

/** "x of y" bar. Text label is always rendered by the caller; the bar is decorative. */
export function FillMeter({
  filled,
  total,
  className,
  tone = "leaf",
}: {
  filled: number;
  total: number;
  className?: string;
  tone?: "leaf" | "light";
}) {
  const pct = total > 0 ? Math.min(100, Math.round((filled / total) * 100)) : 0;
  const full = pct >= 100;
  return (
    <div
      aria-hidden
      className={cn(
        "h-2.5 w-full overflow-hidden rounded-full",
        tone === "leaf" ? "bg-[oklch(0.92_0.02_110)]" : "bg-white/20",
        className,
      )}
    >
      <div
        className={cn(
          "h-full rounded-full transition-[width] duration-500",
          full ? "bg-turmeric" : tone === "leaf" ? "bg-primary" : "bg-white",
        )}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
