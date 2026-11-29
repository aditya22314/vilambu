import { cn } from "@/lib/utils";

/**
 * Vilambu mark: a banana leaf (cut straight at the wide end, as served at a sadya) with a serving
 * of rice and a turmeric curry. Source of truth: public/brand/vilambu-mark.svg (PWA icons are
 * generated from it by `npm run icons`).
 */
export function LogoMark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={cn("size-9 shrink-0", className)}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <rect width="64" height="64" rx="15" fill="#1d5a33" />
      <g transform="rotate(-24 32 33)">
        <path d="M7.5 22 L8.4 45.5 C24 51 44 47.5 59 33.5 C44 20.5 23 17 7.5 22 Z" fill="#7cc36a" />
        <path
          d="M17 33.8 L21 25 M25 34 L29.4 23.8 M33 34 L37.4 24.8 M41 33.9 L45 26.8 M49 33.8 L51.6 29.6 M17.6 34.3 L21.6 44.6 M41.6 34 L45.4 42 M49.6 33.9 L52 37.8"
          stroke="#62ad57"
          strokeWidth="1.2"
          strokeLinecap="round"
        />
        <path
          d="M8 34 C25 34.6 42 34.4 58 33.5"
          stroke="#eaf6d8"
          strokeWidth="2"
          strokeLinecap="round"
          fill="none"
        />
        <circle cx="30" cy="40.6" r="5.8" fill="#fbf6e9" />
        <circle cx="36.5" cy="27.4" r="3.6" fill="#f0b135" />
      </g>
    </svg>
  );
}

/** Mark + bilingual wordmark. */
export function Logo({
  className,
  compact,
  wordmarkClassName,
}: {
  className?: string;
  compact?: boolean;
  wordmarkClassName?: string;
}) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark title="Vilambu" />
      <span className={cn("flex flex-col gap-0.5 leading-none", wordmarkClassName)} aria-hidden>
        <span className="font-display text-[1.3rem] font-semibold tracking-tight">Vilambu</span>
        {!compact && (
          <span lang="ml" className="font-display text-muted-foreground text-xs leading-tight">
            വിളമ്പ്
          </span>
        )}
      </span>
    </span>
  );
}
