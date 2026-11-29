import {
  BadgeCheck,
  Ban,
  BellRing,
  CheckCheck,
  CircleCheck,
  CircleX,
  Flag,
  Hourglass,
  MapPinOff,
  MapPinCheck,
  PauseCircle,
  Radio,
  ShieldAlert,
  Sprout,
  TriangleAlert,
  Undo2,
  UserX,
  type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

/** Claim statuses + derived UI states + event/plan statuses. */
export type ChipStatus =
  | "CONFIRMED"
  | "WAITLISTED"
  | "RECONFIRMED"
  | "RELEASED"
  | "CANCELLED"
  | "CHECKED_IN"
  | "NO_SHOW"
  | "NEEDS_RECONFIRM"
  | "FLAGGED"
  | "NOT_ARRIVED"
  | "OPEN"
  | "CLOSED"
  | "COMPLETED"
  | "TRIAL"
  | "ACTIVE"
  | "EXPIRED";

type Tone = "ok" | "okStrong" | "info" | "wait" | "attn" | "bad" | "gone";

const MAP: Record<ChipStatus, { tone: Tone; icon: LucideIcon }> = {
  CONFIRMED: { tone: "ok", icon: CircleCheck },
  RECONFIRMED: { tone: "okStrong", icon: CheckCheck },
  WAITLISTED: { tone: "wait", icon: Hourglass },
  NEEDS_RECONFIRM: { tone: "attn", icon: BellRing },
  RELEASED: { tone: "gone", icon: Undo2 },
  CANCELLED: { tone: "gone", icon: CircleX },
  CHECKED_IN: { tone: "info", icon: MapPinCheck },
  FLAGGED: { tone: "attn", icon: ShieldAlert },
  NOT_ARRIVED: { tone: "attn", icon: MapPinOff },
  NO_SHOW: { tone: "bad", icon: UserX },
  OPEN: { tone: "ok", icon: Radio },
  CLOSED: { tone: "wait", icon: PauseCircle },
  COMPLETED: { tone: "gone", icon: Flag },
  TRIAL: { tone: "wait", icon: Sprout },
  ACTIVE: { tone: "ok", icon: BadgeCheck },
  EXPIRED: { tone: "bad", icon: TriangleAlert },
};

const TONE: Record<Tone, string> = {
  ok: "bg-ok-soft text-ok border-ok/25",
  okStrong: "bg-ok text-white border-ok",
  info: "bg-info-soft text-info border-info/25",
  wait: "bg-wait-soft text-wait border-wait/25",
  attn: "bg-attn-soft text-attn border-attn/40 border-dashed",
  bad: "bg-bad-soft text-bad border-bad/30",
  gone: "bg-gone-soft text-gone border-gone/20",
};

/** Cancelled events use the "bad" tone (different from a cancelled claim). */
export function StatusChip({
  status,
  label,
  size = "md",
  className,
  eventCancelled,
}: {
  status: ChipStatus;
  /** Override the translated label (e.g. "Confirm by 9 PM"). */
  label?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
  eventCancelled?: boolean;
}) {
  const t = useTranslations("status");
  const def = MAP[status];
  const Icon = eventCancelled ? Ban : def.icon;
  const tone = eventCancelled ? "bad" : def.tone;
  return (
    <span
      data-status={status}
      className={cn(
        // Never wider than its container: a long label ("Confirm by 9:30 PM" in Malayalam, large
        // system font) wraps inside the pill instead of pushing the row off-screen.
        "inline-flex w-fit max-w-full items-center gap-1 rounded-full border font-semibold [&_svg]:shrink-0",
        size === "sm" && "min-h-6 px-2 py-0.5 text-xs leading-tight [&_svg]:size-3.5",
        size === "md" && "min-h-7 px-2.5 py-0.5 text-[0.8rem] leading-tight [&_svg]:size-4",
        size === "lg" && "min-h-9 px-3.5 py-1 text-[0.95rem] leading-tight [&_svg]:size-5",
        TONE[tone],
        className,
      )}
    >
      <Icon aria-hidden strokeWidth={2.4} />
      {label ?? t(status)}
    </span>
  );
}
