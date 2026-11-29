"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CalendarDays, CircleUser, Settings, ShieldCheck, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const ICONS = {
  events: CalendarDays,
  settings: Settings,
  me: CircleUser,
  admin: ShieldCheck,
} satisfies Record<string, LucideIcon>;

export interface NavTab {
  href: string;
  label: string;
  icon: keyof typeof ICONS;
  /** Extra path prefixes that mark this tab active. */
  match?: string[];
  /** Only the exact href path (plus `match` prefixes) is active, not its sub-paths. */
  exact?: boolean;
}

/** Horizontal tab bar under the header. Active state from the pathname. */
export function NavTabs({ tabs }: { tabs: NavTab[] }) {
  const pathname = usePathname();
  return (
    <nav className="-mb-px flex gap-1 overflow-x-auto" aria-label="Sections">
      {tabs.map((tab) => {
        const base = tab.href.split("?")[0];
        const active =
          pathname === base ||
          (tab.match ?? []).some((p) => pathname === p || pathname.startsWith(p + "/")) ||
          (!tab.exact && pathname.startsWith(base + "/"));
        const Icon = ICONS[tab.icon];
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex h-12 items-center gap-2 border-b-[3px] px-3 text-[0.95rem] font-semibold whitespace-nowrap transition-colors",
              active
                ? "border-primary text-foreground"
                : "text-muted-foreground hover:text-foreground border-transparent",
            )}
          >
            <Icon className="size-[1.1rem]" aria-hidden />
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
