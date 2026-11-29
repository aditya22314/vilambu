import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function EmptyState({
  icon: Icon,
  title,
  body,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  body?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "border-border bg-card/60 flex flex-col items-center rounded-2xl border border-dashed px-6 py-10 text-center",
        className,
      )}
    >
      <span className="bg-leaf-soft text-primary mb-3 inline-flex size-14 items-center justify-center rounded-full">
        <Icon className="size-7" aria-hidden />
      </span>
      <p className="font-display text-lg font-semibold">{title}</p>
      {body && <p className="text-muted-foreground mt-1 max-w-sm text-[0.95rem]">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
