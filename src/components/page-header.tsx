import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { cn } from "@/lib/utils";

export function PageHeader({
  title,
  description,
  back,
  actions,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  back?: { href: string; label: string };
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("mb-5 space-y-2", className)}>
      {back && (
        <Link
          href={back.href}
          className="text-muted-foreground hover:text-foreground -my-1 -ml-1 inline-flex min-h-11 items-center gap-0.5 rounded-lg pr-2 text-sm font-semibold"
        >
          <ChevronLeft className="size-5" aria-hidden />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 className="text-[1.65rem] font-semibold tracking-tight sm:text-3xl">{title}</h1>
          {description && <div className="text-muted-foreground text-[0.98rem]">{description}</div>}
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
    </div>
  );
}

export function SectionTitle({
  children,
  count,
  className,
  action,
}: {
  children: React.ReactNode;
  count?: number;
  className?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className={cn("mb-3 flex items-center justify-between gap-2", className)}>
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        {children}
        {count !== undefined && (
          <span className="bg-muted text-muted-foreground tabular rounded-full px-2 py-0.5 font-sans text-sm font-semibold">
            {count}
          </span>
        )}
      </h2>
      {action}
    </div>
  );
}
