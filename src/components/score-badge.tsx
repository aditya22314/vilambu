import { Star } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/** Reliability score (0–1) → "92%" with a star, or "New" until 3 counted shifts. */
export function ScoreBadge({
  score,
  className,
  size = "sm",
}: {
  score: number | null | undefined;
  className?: string;
  size?: "sm" | "lg";
}) {
  const t = useTranslations("common");
  const isNew = score == null;
  const pct = isNew ? null : Math.round(score * 100);
  const high = pct !== null && pct >= 90;
  return (
    <span
      className={cn(
        "tabular inline-flex shrink-0 items-center gap-1 rounded-full border font-semibold whitespace-nowrap",
        size === "sm" ? "h-6 px-2 text-xs [&_svg]:size-3.5" : "h-9 px-3 text-base [&_svg]:size-4",
        isNew
          ? "border-leaf/30 bg-leaf-soft text-secondary-foreground"
          : high
            ? "border-turmeric bg-turmeric/25 text-turmeric-ink"
            : "border-border bg-muted text-foreground",
        className,
      )}
    >
      <Star aria-hidden className={cn(high && "fill-turmeric stroke-turmeric-ink")} />
      {isNew ? t("new") : `${pct}%`}
    </span>
  );
}
