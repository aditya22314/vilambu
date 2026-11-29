import { cn } from "@/lib/utils";

function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="skeleton"
      aria-hidden
      className={cn("animate-pulse rounded-xl bg-[oklch(0.93_0.015_95)]", className)}
      {...props}
    />
  );
}

export { Skeleton };
