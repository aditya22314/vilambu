import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function InfoRow({
  icon: Icon,
  label,
  children,
  className,
  emphasis,
}: {
  icon: LucideIcon;
  label: string;
  children: React.ReactNode;
  className?: string;
  emphasis?: boolean;
}) {
  return (
    <div className={cn("flex gap-3", className)}>
      <span
        className={cn(
          "mt-0.5 inline-flex size-9 shrink-0 items-center justify-center rounded-lg",
          emphasis ? "bg-turmeric/25 text-turmeric-ink" : "bg-leaf-soft text-primary",
        )}
      >
        <Icon className="size-[1.15rem]" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <div className="text-muted-foreground text-xs font-semibold">{label}</div>
        <div className="text-[0.98rem] leading-snug font-medium break-words">{children}</div>
      </div>
    </div>
  );
}
