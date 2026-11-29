"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  ChevronDown,
  CircleCheck,
  EllipsisVertical,
  MessageCircle,
  Phone,
  Search,
  ShieldAlert,
  Trash2,
  UserCheck,
  UserX,
  WifiOff,
  X,
} from "lucide-react";
import { ActionButton } from "@/components/action-button";
import { FillMeter } from "@/components/fill-meter";
import { ScoreBadge } from "@/components/score-badge";
import { StatusChip } from "@/components/status-chip";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { matchesQuery } from "@/lib/roster-search";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { claimChip } from "@/lib/claim-ui";
import { displayPhone, isDeletedPhone } from "@/lib/format";
import { waDigits } from "@/lib/phone";
import { formatTime, HOUR } from "@/lib/time";
import { cn } from "@/lib/utils";
import {
  markAttendanceAction,
  removeFromRosterAction,
  reviewCheckInAction,
} from "@/server/actions/roster";
import { AddWorkerSheet } from "./add-worker-sheet";
import type { EventStatus, RosterClaim, RosterMeta, RosterRole } from "./types";

const POLL_MS = 5000;
/** Above this many people the roster gets a search box and filter chips. */
const SEARCH_FROM = 12;

type Filter = "all" | "needsYou" | "waitlist";

type GroupKey = "attention" | "missing" | "arrived" | "coming" | "confirmed" | "waitlist" | "gone";

/**
 * Display grouping only. Once report time has passed, anyone still holding a spot without
 * checking in is "not here yet" — the supervisor's main question at the venue.
 */
function groupOf(c: RosterClaim, started: boolean): GroupKey {
  if (c.status === "CHECKED_IN") return c.checkInFlagged ? "attention" : "arrived";
  if (started && (c.status === "CONFIRMED" || c.status === "RECONFIRMED")) return "missing";
  if (c.status === "CONFIRMED") return c.reconfirmDeadline ? "attention" : "confirmed";
  if (c.status === "RECONFIRMED") return "coming";
  if (c.status === "WAITLISTED") return "waitlist";
  return "gone";
}

const GROUP_ORDER: GroupKey[] = [
  "attention",
  "missing",
  "arrived",
  "coming",
  "confirmed",
  "waitlist",
  "gone",
];
const GROUP_LABEL = {
  attention: "groupAttention",
  missing: "groupMissing",
  arrived: "groupArrived",
  coming: "groupComing",
  confirmed: "groupConfirmed",
  waitlist: "groupWaitlist",
  gone: "groupGone",
} as const;

/**
 * Live roster. Server renders the first snapshot; this polls /api/c/events/:id/roster every 5 s
 * (paused while the tab is hidden) and after every action. Whichever snapshot is newer wins.
 */
export function RosterView({
  meta,
  initialRoles,
  initialStatus,
  renderedAt,
}: {
  meta: RosterMeta;
  initialRoles: RosterRole[];
  initialStatus: EventStatus;
  renderedAt: number;
}) {
  const t = useTranslations();
  const locale = useLocale();
  const [polled, setPolled] = useState<{
    at: number;
    roles: RosterRole[];
    status: EventStatus;
  } | null>(null);
  const [offline, setOffline] = useState(false);
  const [now, setNow] = useState(renderedAt);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const useServer = !polled || polled.at < renderedAt;
  const roles = useServer ? initialRoles : polled.roles;
  const status = useServer ? initialStatus : polled.status;
  const lastUpdated = useServer ? renderedAt : polled.at;

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/c/events/${meta.eventId}/roster`, { cache: "no-store" });
      const json = await res.json();
      if (!json.ok) throw new Error(json.error);
      const at = Date.now();
      setPolled({ at, roles: json.roles, status: json.event.status });
      setNow(at);
      setOffline(false);
    } catch {
      setOffline(true);
    }
  }, [meta.eventId]);

  useEffect(() => {
    let id: ReturnType<typeof setInterval> | undefined;
    const start = () => {
      if (!id) id = setInterval(refresh, POLL_MS);
    };
    const stop = () => {
      if (id) clearInterval(id);
      id = undefined;
    };
    const onVis = () => {
      if (document.visibilityState === "visible") {
        void refresh();
        start();
      } else stop();
    };
    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [refresh]);

  const started = now >= new Date(meta.reportAt).getTime();
  const totals = useMemo(() => {
    const sum = (f: (r: RosterRole) => number) => roles.reduce((s, r) => s + f(r), 0);
    const inGroup = (g: GroupKey) =>
      sum((r) => r.claims.filter((c) => groupOf(c, started) === g).length);
    return {
      filled: sum((r) => Math.min(r.counts.filled, r.headcount)),
      headcount: sum((r) => r.headcount),
      coming: sum((r) => r.counts.reconfirmed),
      arrived: sum((r) => r.counts.checkedIn),
      waitlist: sum((r) => r.counts.waitlisted),
      attention: inGroup("attention"),
      missing: inGroup("missing"),
    };
  }, [roles, started]);

  const attendanceOpen =
    now >= new Date(meta.reportAt).getTime() - HOUR &&
    now <= new Date(meta.correctionDeadline).getTime();
  const selected = roles.flatMap((r) => r.claims).find((c) => c.id === selectedId) ?? null;
  const people = roles.reduce((n, r) => n + r.claims.length, 0);
  const showTools = people > SEARCH_FROM;
  const filtering = showTools && (query.trim() !== "" || filter !== "all");
  const visible = (c: RosterClaim) => {
    if (!filtering) return true;
    const g = groupOf(c, started);
    if (filter === "needsYou" && g !== "attention" && g !== "missing") return false;
    if (filter === "waitlist" && g !== "waitlist") return false;
    return matchesQuery(c, query);
  };
  const live = status === "OPEN" || status === "CLOSED";

  return (
    <div className="space-y-5">
      {/* Live summary */}
      <section aria-label={t("roster.live")} className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          {offline ? (
            <span className="text-bad inline-flex items-center gap-1.5 font-semibold" role="status">
              <WifiOff className="size-4" aria-hidden />
              {t("roster.offline")}
            </span>
          ) : (
            <span
              className="text-muted-foreground inline-flex items-center gap-2 font-semibold"
              role="status"
            >
              {live && (
                <span className="relative flex size-2.5" aria-hidden>
                  <span className="bg-primary absolute inline-flex size-full animate-ping rounded-full opacity-60" />
                  <span className="bg-primary relative inline-flex size-2.5 rounded-full" />
                </span>
              )}
              {live && <span className="text-primary">{t("roster.live")}</span>}
              {t("roster.updatedAt", { time: formatTime(new Date(lastUpdated), locale) })}
            </span>
          )}
          <AddWorkerSheet
            eventId={meta.eventId}
            roles={roles}
            onAdded={refresh}
            checkInOpen={
              now >= new Date(meta.reportAt).getTime() - HOUR &&
              now <= new Date(meta.endAt).getTime()
            }
          />
        </div>
        <dl className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          <Stat
            label={t("roster.statFilled")}
            value={`${totals.filled}/${totals.headcount}`}
            tone="leaf"
          />
          {started ? (
            <Stat
              label={t("roster.statMissing")}
              value={totals.missing}
              tone={totals.missing ? "attn" : "plain"}
            />
          ) : (
            <Stat label={t("roster.statComing")} value={totals.coming} tone="ok" />
          )}
          <Stat label={t("roster.statArrived")} value={totals.arrived} tone="info" />
          <Stat label={t("roster.statWaitlist")} value={totals.waitlist} tone="wait" />
          <Stat
            label={t("roster.statAttention")}
            value={totals.attention}
            tone={totals.attention ? "attn" : "plain"}
            className="max-sm:col-span-2"
          />
        </dl>
      </section>

      {showTools && (
        <div
          data-roster-tools
          className="bg-background/95 sticky-below-header bleed-gutter px-gutter z-20 space-y-2 py-2 backdrop-blur sm:static sm:mx-0 sm:px-0"
        >
          <div className="relative">
            <Search
              className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2"
              aria-hidden
            />
            <Input
              type="search"
              inputMode="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("roster.searchPlaceholder")}
              aria-label={t("roster.searchPlaceholder")}
              className="pl-10"
            />
          </div>
          <div className="flex gap-2 overflow-x-auto" role="group" aria-label={t("roster.filter")}>
            {(
              [
                ["all", t("roster.filterAll", { count: people })],
                [
                  "needsYou",
                  t("roster.filterNeedsYou", { count: totals.attention + totals.missing }),
                ],
                ["waitlist", t("roster.filterWaitlist", { count: totals.waitlist })],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                aria-pressed={filter === k}
                onClick={() => setFilter(k)}
                className={cn(
                  "inline-flex min-h-11 shrink-0 items-center rounded-full border px-4 text-sm font-semibold whitespace-nowrap",
                  filter === k
                    ? "border-primary bg-leaf-soft text-secondary-foreground"
                    : "bg-card hover:bg-accent",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Roles */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {roles.map((r) => (
          <RoleBlock
            key={r.id}
            role={r}
            locale={locale}
            now={now}
            started={started}
            visible={visible}
            filtering={filtering}
            onSelect={setSelectedId}
            onChanged={refresh}
          />
        ))}
      </div>

      <PersonSheet
        claim={selected}
        roleName={roles.find((r) => r.claims.some((c) => c.id === selectedId))?.name ?? ""}
        attendanceOpen={attendanceOpen}
        reportAt={meta.reportAt}
        now={now}
        onClose={() => setSelectedId(null)}
        onChanged={refresh}
      />
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
  className,
}: {
  label: string;
  value: number | string;
  tone: "leaf" | "ok" | "info" | "wait" | "attn" | "plain";
  className?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border px-3 py-2",
        tone === "leaf" && "bg-leaf-deep text-primary-foreground border-leaf-deep",
        tone === "ok" && "bg-ok-soft border-ok/20",
        tone === "info" && "bg-info-soft border-info/20",
        tone === "wait" && "bg-wait-soft border-wait/20",
        tone === "attn" && "bg-attn-soft border-attn/40 border-dashed",
        tone === "plain" && "bg-card",
        className,
      )}
    >
      <dd className="font-display tabular text-2xl leading-tight font-bold">{value}</dd>
      <dt
        className={cn(
          "text-xs font-semibold",
          tone === "leaf" ? "text-white/80" : "text-muted-foreground",
        )}
      >
        {label}
      </dt>
    </div>
  );
}

function RoleBlock({
  role,
  locale,
  now,
  started,
  visible,
  filtering,
  onSelect,
  onChanged,
}: {
  role: RosterRole;
  locale: string;
  now: number;
  started: boolean;
  visible: (c: RosterClaim) => boolean;
  filtering: boolean;
  onSelect: (id: string) => void;
  onChanged: () => void;
}) {
  const t = useTranslations();
  const [showGone, setShowGone] = useState(false);
  const allGroups = useMemo(() => {
    const g = new Map<GroupKey, RosterClaim[]>();
    for (const c of role.claims) {
      const k = groupOf(c, started);
      g.set(k, [...(g.get(k) ?? []), c]);
    }
    return g;
  }, [role.claims, started]);
  // Waitlist numbers come from the full list, so they stay right while searching.
  const waitlistIds = (allGroups.get("waitlist") ?? []).map((c) => c.id);
  const groups = new Map<GroupKey, RosterClaim[]>();
  for (const [k, list] of allGroups) {
    const shown = list.filter(visible);
    if (shown.length) groups.set(k, shown);
  }
  if (filtering && groups.size === 0) return null;

  return (
    <section className="bg-card overflow-hidden rounded-2xl border shadow-[var(--shadow-card)]">
      <header className="space-y-2 border-b px-4 pt-4 pb-3">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-xl font-semibold">{role.name}</h2>
          <span className="text-muted-foreground tabular text-sm font-semibold">
            {t("roster.perHead", { amount: role.payPerHead })}
          </span>
        </div>
        <FillMeter filled={role.counts.filled} total={role.headcount} />
        <p className="tabular text-sm font-semibold">
          {t("shift.filled", { filled: role.counts.filled, total: role.headcount })}
          {role.counts.waitlisted > 0 && (
            <span className="text-wait">
              {" "}
              · {t("caterer.waiting", { count: role.counts.waitlisted })}
            </span>
          )}
        </p>
      </header>
      {role.claims.length === 0 ? (
        <p className="text-muted-foreground px-4 py-6 text-center text-[0.95rem]">
          {t("roster.emptyRole")}
        </p>
      ) : (
        <div className="divide-y">
          {GROUP_ORDER.filter((k) => groups.has(k)).map((k) => {
            const list = groups.get(k)!;
            const collapsed = k === "gone" && !showGone && !filtering;
            return (
              <div key={k}>
                {k === "gone" ? (
                  <button
                    type="button"
                    onClick={() => setShowGone((s) => !s)}
                    aria-expanded={showGone}
                    className="bg-muted/60 text-muted-foreground hover:bg-muted flex min-h-11 w-full cursor-pointer items-center justify-between px-4 py-2 text-left text-xs font-bold"
                  >
                    <span>
                      {t(`roster.${GROUP_LABEL[k]}`)} · {list.length}
                    </span>
                    <ChevronDown
                      className={cn("size-4 transition-transform", showGone && "rotate-180")}
                      aria-hidden
                    />
                  </button>
                ) : (
                  <h3
                    className={cn(
                      "flex items-center px-4 py-2 font-sans text-xs leading-normal font-bold",
                      k === "attention" || k === "missing"
                        ? "bg-attn-soft text-attn"
                        : "bg-muted/60 text-muted-foreground",
                    )}
                  >
                    {t(`roster.${GROUP_LABEL[k]}`)} · {list.length}
                  </h3>
                )}
                {!collapsed && (
                  <ul className="divide-y">
                    {list.map((c) => (
                      <PersonRow
                        key={c.id}
                        claim={c}
                        locale={locale}
                        now={now}
                        missing={k === "missing"}
                        waitlistPos={k === "waitlist" ? waitlistIds.indexOf(c.id) + 1 : null}
                        onSelect={() => onSelect(c.id)}
                        onChanged={onChanged}
                      />
                    ))}
                  </ul>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

type RosterT = ReturnType<typeof useTranslations<"roster">>;

function distanceLabel(t: RosterT, m: number | null) {
  if (m == null) return t("flaggedNoGps");
  const d = m >= 1000 ? t("km", { value: (m / 1000).toFixed(1) }) : t("m", { value: m });
  return t("flaggedFar", { distance: d });
}

function subline(t: RosterT, c: RosterClaim, locale: string) {
  if (c.status === "CHECKED_IN" && c.checkInFlagged) return distanceLabel(t, c.checkInDistanceM);
  if (c.status === "CHECKED_IN" && c.checkedInAt)
    return t("arrivedAt", { time: formatTime(new Date(c.checkedInAt), locale) });
  if (c.status === "CONFIRMED")
    return c.reconfirmDeadline
      ? t("replyBy", { time: formatTime(new Date(c.reconfirmDeadline), locale) })
      : t("notAsked");
  return null;
}

function PersonRow({
  claim: c,
  locale,
  now,
  missing,
  waitlistPos,
  onSelect,
  onChanged,
}: {
  claim: RosterClaim;
  locale: string;
  now: number;
  missing: boolean;
  waitlistPos: number | null;
  onSelect: () => void;
  onChanged: () => void;
}) {
  const t = useTranslations();
  const tr = useTranslations("roster");
  const deleted = isDeletedPhone(c.user.phone);
  const chip = missing ? "NOT_ARRIVED" : claimChip(c, now);
  const sub = subline(tr, c, locale);
  const flagged = c.status === "CHECKED_IN" && c.checkInFlagged;
  return (
    <li className="flex items-center gap-2 px-3 py-2.5 sm:px-4">
      <button
        type="button"
        onClick={onSelect}
        className="hover:bg-accent/60 -my-1 flex min-h-12 min-w-0 flex-1 items-center gap-3 rounded-xl px-1 py-1 text-left"
      >
        {waitlistPos !== null && (
          <span className="bg-wait-soft text-wait tabular inline-flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold">
            #{waitlistPos}
          </span>
        )}
        <span className="min-w-0 flex-1">
          {/* Names wrap (never truncated): two "Fathima K…" rows would be indistinguishable. */}
          <span className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span
              className={cn(
                "min-w-0 leading-snug font-semibold break-words",
                deleted && "text-muted-foreground italic",
              )}
            >
              {deleted ? t("common.deletedUser") : (c.user.name ?? t("common.noName"))}
            </span>
            <ScoreBadge score={c.user.score} />
          </span>
          <span className="text-muted-foreground flex flex-wrap items-center gap-x-2 text-xs font-medium">
            {!deleted && <span className="tabular">{displayPhone(c.user.phone)}</span>}
            {sub && <span className={cn(flagged && "text-attn font-semibold")}>{sub}</span>}
            {c.addedManually && <span>· {t("roster.manual")}</span>}
            {c.lateDrop && <span className="text-bad">· {t("roster.lateDrop")}</span>}
          </span>
        </span>
        <StatusChip status={chip} size="sm" className="max-[380px]:hidden" />
      </button>
      {flagged ? (
        // Approve is one tap. Reject (→ no-show, hurts their score) lives in the ⋮ sheet so a
        // mis-tap at a crowded venue can't mark someone absent.
        <ActionButton
          variant="secondary"
          className="min-w-11 px-3"
          aria-label={t("roster.approve")}
          action={reviewCheckInAction.bind(null, { claimId: c.id, approve: true })}
          successMessage={t("roster.approvedToast")}
          onSuccess={onChanged}
        >
          <CircleCheck aria-hidden />
          <span className="max-sm:sr-only">{t("roster.approve")}</span>
        </ActionButton>
      ) : missing && !deleted ? (
        <Button asChild variant="outline" className="min-w-11 px-3">
          <a href={`tel:${c.user.phone}`} aria-label={t("roster.call")}>
            <Phone aria-hidden />
            <span className="max-sm:sr-only">{t("roster.call")}</span>
          </a>
        </Button>
      ) : c.remindUrl ? (
        <Button asChild variant="whatsapp" className="min-w-11 px-3">
          <a
            href={c.remindUrl}
            target="_blank"
            rel="noreferrer"
            aria-label={t("caterer.remindOnWhatsApp")}
          >
            <MessageCircle aria-hidden />
            <span className="max-sm:sr-only">{t("roster.remind")}</span>
          </a>
        </Button>
      ) : null}
      <Button
        type="button"
        size="icon"
        variant="ghost"
        className="-mr-1.5"
        aria-label={t("roster.personActions")}
        onClick={onSelect}
      >
        <EllipsisVertical aria-hidden />
      </Button>
    </li>
  );
}

function PersonSheet({
  claim: c,
  roleName,
  attendanceOpen,
  reportAt,
  now,
  onClose,
  onChanged,
}: {
  claim: RosterClaim | null;
  roleName: string;
  attendanceOpen: boolean;
  reportAt: string;
  now: number;
  onClose: () => void;
  onChanged: () => void;
}) {
  const t = useTranslations();
  const tr = useTranslations("roster");
  const done = () => {
    onChanged();
    onClose();
  };
  const deleted = c ? isDeletedPhone(c.user.phone) : false;
  const name = c ? (deleted ? t("common.deletedUser") : (c.user.name ?? t("common.noName"))) : "";
  const canMark = c && ["CONFIRMED", "RECONFIRMED", "NO_SHOW", "CHECKED_IN"].includes(c.status);
  const canRemove = c && ["CONFIRMED", "RECONFIRMED", "WAITLISTED"].includes(c.status);
  const beforeReport = now < new Date(reportAt).getTime() - HOUR;

  return (
    <Sheet open={Boolean(c)} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="bottom">
        {c && (
          <>
            <SheetHeader>
              <SheetTitle className="flex items-center gap-2">
                {name}
                <ScoreBadge score={c.user.score} />
              </SheetTitle>
              <SheetDescription className="flex flex-wrap items-center gap-2">
                <span>{roleName}</span>
                <StatusChip status={claimChip(c, now)} size="sm" />
              </SheetDescription>
            </SheetHeader>
            <div className="space-y-4 px-5 pb-5">
              {!deleted && (
                <div className="grid grid-cols-2 gap-2">
                  <Button asChild variant="outline">
                    <a href={`tel:${c.user.phone}`}>
                      <Phone aria-hidden />
                      {t("roster.call")}
                    </a>
                  </Button>
                  <Button asChild variant="outline">
                    <a
                      href={`https://wa.me/${waDigits(c.user.phone)}`}
                      target="_blank"
                      rel="noreferrer"
                    >
                      <MessageCircle aria-hidden />
                      {t("roster.whatsapp")}
                    </a>
                  </Button>
                </div>
              )}
              {c.remindUrl && (
                <Button asChild variant="whatsapp" size="lg" className="w-full">
                  <a href={c.remindUrl} target="_blank" rel="noreferrer">
                    <MessageCircle aria-hidden />
                    {t("caterer.remindOnWhatsApp")}
                  </a>
                </Button>
              )}
              {c.status === "CHECKED_IN" && c.checkInFlagged && (
                <div className="border-attn/40 bg-attn-soft space-y-3 rounded-xl border border-dashed p-3">
                  <p className="text-attn flex items-center gap-2 font-semibold">
                    <ShieldAlert className="size-5" aria-hidden />
                    {distanceLabel(tr, c.checkInDistanceM)}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <ActionButton
                      action={reviewCheckInAction.bind(null, { claimId: c.id, approve: true })}
                      successMessage={t("roster.approvedToast")}
                      onSuccess={done}
                    >
                      <CircleCheck aria-hidden />
                      {t("roster.approve")}
                    </ActionButton>
                    <ActionButton
                      variant="danger"
                      action={reviewCheckInAction.bind(null, { claimId: c.id, approve: false })}
                      successMessage={t("roster.rejectedToast")}
                      onSuccess={done}
                    >
                      <X aria-hidden />
                      {t("roster.reject")}
                    </ActionButton>
                  </div>
                </div>
              )}
              {canMark &&
                (attendanceOpen ? (
                  <div className="grid grid-cols-2 gap-2">
                    <ActionButton
                      variant="secondary"
                      disabled={c.status === "CHECKED_IN" && !c.checkInFlagged}
                      action={markAttendanceAction.bind(null, { claimId: c.id, attended: true })}
                      successMessage={t("roster.markedToast")}
                      onSuccess={done}
                    >
                      <UserCheck aria-hidden />
                      {t("roster.markArrived")}
                    </ActionButton>
                    <ActionButton
                      variant="danger"
                      disabled={c.status === "NO_SHOW"}
                      action={markAttendanceAction.bind(null, { claimId: c.id, attended: false })}
                      successMessage={t("roster.markedToast")}
                      onSuccess={done}
                    >
                      <UserX aria-hidden />
                      {t("roster.markNoShow")}
                    </ActionButton>
                  </div>
                ) : (
                  <p className="text-muted-foreground text-sm">
                    {beforeReport ? t("roster.attendanceLater") : t("roster.correctionClosed")}
                  </p>
                ))}
              {canRemove && (
                <ActionButton
                  variant="ghost"
                  className="text-bad hover:bg-bad-soft hover:text-bad w-full"
                  action={removeFromRosterAction.bind(null, { claimId: c.id })}
                  successMessage={t("roster.removedToast")}
                  onSuccess={done}
                  confirm={{
                    title: t("roster.removeTitle", { name }),
                    description: t("roster.removeBody"),
                    confirmLabel: t("roster.removeConfirm"),
                    destructive: true,
                  }}
                >
                  <Trash2 aria-hidden />
                  {t("roster.remove")}
                </ActionButton>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
