import { Skeleton } from "@/components/ui/skeleton";

export function CardListSkeleton({ count = 3, grid }: { count?: number; grid?: boolean }) {
  return (
    <div className={grid ? "grid gap-3 sm:grid-cols-2 lg:grid-cols-3" : "space-y-3"} aria-busy>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="bg-card flex gap-3 rounded-2xl border p-4">
          <Skeleton className="h-[4.6rem] w-16 shrink-0" />
          <div className="flex-1 space-y-2 pt-1">
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-3 w-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function PageSkeleton({ grid }: { grid?: boolean }) {
  return (
    <div className="space-y-5" aria-busy>
      <span className="sr-only" role="status">
        Loading…
      </span>
      <Skeleton className="h-9 w-2/3 max-w-sm" />
      <Skeleton className="h-14 w-full" />
      <CardListSkeleton grid={grid} />
    </div>
  );
}

export function TicketSkeleton() {
  return (
    <div className="space-y-5" aria-busy>
      <span className="sr-only" role="status">
        Loading…
      </span>
      <div className="bg-card overflow-hidden rounded-3xl border">
        <div className="bg-leaf-veins h-44 opacity-80" />
        <div className="space-y-4 p-5">
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-10 w-5/6" />
          <Skeleton className="h-10 w-2/3" />
        </div>
      </div>
      <Skeleton className="h-36 w-full rounded-2xl" />
    </div>
  );
}
