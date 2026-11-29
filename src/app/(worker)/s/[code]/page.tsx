import { cache } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import {
  ArrowRight,
  Ban,
  Bus,
  ChevronDown,
  Clock,
  Flag,
  MapPin,
  NotebookText,
  PauseCircle,
  Shirt,
  Sparkles,
} from "lucide-react";
import { DateTile } from "@/components/date-tile";
import { FillMeter } from "@/components/fill-meter";
import { InfoRow } from "@/components/info-row";
import { StatusChip, type ChipStatus } from "@/components/status-chip";
import { claimChip } from "@/lib/claim-ui";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatDate, formatTime } from "@/lib/time";
import { durationHours, formatLongDate, venueMapHref } from "@/lib/format";
import { prisma } from "@/server/db";
import { getSession } from "@/server/auth/session";
import { getShiftPage } from "@/server/queries/shift";
import { ClaimButton, IntentLink, ResumeClaim } from "./claim-button";

const load = cache(async (code: string) => {
  const session = await getSession();
  return getShiftPage(prisma, code, session?.userId ?? null);
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<Metadata> {
  const data = await load((await params).code);
  if (!data) return {};
  const [t, locale] = [await getTranslations("shift"), await getLocale()];
  const title = `${data.event.title} — ${data.caterer.name}`;
  const description = `${data.caterer.name} ${t("needsStaff")} · ${formatDate(data.event.reportAt, locale)} ${formatTime(data.event.reportAt, locale)} · ${data.event.venueName}`;
  return { title, description, openGraph: { title, description, type: "website" } };
}

/** Public shift page — opened from WhatsApp on cheap Android phones. Server-rendered, tiny JS. */
export default async function ShiftPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const data = await load(code);
  if (!data) notFound();
  const [t, locale] = [await getTranslations(), await getLocale()];
  const { event, eligibility, myClaim } = data;
  const here = `/s/${event.code}`;
  // eslint-disable-next-line react-hooks/purity -- request-time render (dynamic route)
  const now = Date.now();
  const started = now >= new Date(event.reportAt).getTime();
  const closedKey =
    event.status === "CANCELLED" || event.status === "CLOSED" || event.status === "COMPLETED"
      ? (`shift.closed${event.status}` as const)
      : started
        ? ("shift.closedSTARTED" as const)
        : null;
  const myRole = myClaim ? data.roles.find((r) => r.id === myClaim.roleId) : null;
  const priorityBlocked = eligibility.reason === "PRIORITY_WINDOW";
  const notYetOpen = eligibility.reason === "EVENT_NOT_STARTED_CLAIMS";
  const hours = durationHours(event.reportAt, event.endAt);

  const showRoles = !myClaim && !closedKey;
  const pays = data.roles.map((r) => r.payPerHead);
  const payRange =
    pays.length === 0
      ? null
      : Math.min(...pays) === Math.max(...pays)
        ? t("shift.pay", { amount: Math.min(...pays) })
        : `${t("shift.pay", { amount: Math.min(...pays) })}–${Math.max(...pays)}`;
  const myChip: ChipStatus | null = myClaim ? claimChip(myClaim, now) : null;
  const closedTone =
    event.status === "CANCELLED" ? "bad" : event.status === "CLOSED" ? "wait" : "gone";
  const ClosedIcon =
    event.status === "CANCELLED" ? Ban : event.status === "CLOSED" ? PauseCircle : Flag;

  return (
    <div className="space-y-5">
      {/*
        Ticket + roles header share a wrapper so the header can be `sticky bottom`: on a phone the
        ticket fills the first screen, and the bar floats at the bottom ("Pick your role ↓") until
        the roles scroll into view, where it settles in place as the section title. No JS.
      */}
      <div className="space-y-5">
        {/* Already booked: shown first (it's what they came back for). Tone and words follow the
            claim, so a waitlist never looks like a booking. */}
        {myClaim && myChip && (
          <Link
            href={`/me/claims/${myClaim.id}`}
            className={cn(
              "flex flex-wrap items-center gap-3 rounded-2xl border p-4 transition-colors",
              BOOKED_TONE[myChip] ?? BOOKED_TONE.CONFIRMED,
            )}
          >
            <div className="min-w-[13rem] flex-1 space-y-1.5">
              <StatusChip
                status={myChip}
                label={
                  myChip === "NEEDS_RECONFIRM" && myClaim.reconfirmDeadline
                    ? t("me.confirmBy", { time: formatTime(myClaim.reconfirmDeadline, locale) })
                    : undefined
                }
              />
              <p className="font-semibold">
                {myChip === "WAITLISTED"
                  ? `${t("shift.youAreWaitlisted", { position: myClaim.waitlistPosition ?? 1 })}${myRole ? ` · ${myRole.name}` : ""}`
                  : myChip === "NEEDS_RECONFIRM"
                    ? t("claim.stillComingTitle")
                    : myChip === "RELEASED"
                      ? t("claim.releasedBody")
                      : myChip === "CANCELLED"
                        ? t("claim.cancelledBody")
                        : myChip === "NO_SHOW"
                          ? t("claim.noShowBody")
                          : myRole
                            ? t("shift.yourSpot", { role: myRole.name })
                            : t("shift.youAreIn")}
              </p>
              {myChip === "WAITLISTED" && (
                <p className="text-[0.95rem]">{t("claim.waitlistBody")}</p>
              )}
              {(myChip === "CONFIRMED" || myChip === "RECONFIRMED") && (
                <p className="text-[0.95rem]">
                  {t("shift.bookedReport", {
                    time: formatTime(event.reportAt, locale),
                    date: formatDate(event.reportAt, locale),
                  })}
                  {myChip === "CONFIRMED" && (
                    <>
                      {" "}
                      {t("shift.bookedReminder", {
                        time: `${formatDate(event.reconfirmAt, locale)}, ${formatTime(event.reconfirmAt, locale)}`,
                      })}
                    </>
                  )}
                </p>
              )}
            </div>
            <span className="text-primary inline-flex min-h-11 items-center gap-1 text-sm font-bold">
              {t("shift.viewMySpot")}
              <ArrowRight className="size-4" aria-hidden />
            </span>
          </Link>
        )}

        <article className="bg-card overflow-hidden rounded-3xl border shadow-[var(--shadow-lift)]">
          <div className="bg-leaf-veins text-primary-foreground px-5 pt-5 pb-6">
            <p className="text-sm font-semibold text-white/85">
              {data.caterer.name} <span className="text-turmeric">·</span> {t("shift.needsStaff")}
            </p>
            <h1 className="mt-1 text-[1.75rem] leading-tight font-semibold text-white">
              {event.title}
            </h1>
            <div className="mt-4 flex items-center gap-4">
              <DateTile date={event.reportAt} locale={locale} tone="dark" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-white/85">
                  {formatLongDate(event.reportAt, locale)}
                </p>
                <dl className="mt-1.5 flex flex-wrap items-end gap-x-3 gap-y-1">
                  <div>
                    <dt className="text-xs font-semibold text-white/70">{t("shift.report")}</dt>
                    <dd className="tabular text-xl leading-tight font-bold whitespace-nowrap text-white">
                      {formatTime(event.reportAt, locale)}
                    </dd>
                  </div>
                  <span className="pb-0.5 text-lg text-white/50" aria-hidden>
                    →
                  </span>
                  <div>
                    <dt className="text-xs font-semibold text-white/70">{t("shift.ends")}</dt>
                    <dd className="tabular text-xl leading-tight font-bold whitespace-nowrap text-white">
                      {formatTime(event.endAt, locale)}
                    </dd>
                  </div>
                </dl>
                <p className="mt-1 text-xs font-semibold text-white/70">
                  {t("shift.duration", { hours: String(hours) })}
                </p>
              </div>
            </div>
          </div>
          <div className="ticket-perf h-3 bg-transparent" aria-hidden />
          <div className="space-y-4 px-5 pt-2 pb-5">
            <InfoRow icon={MapPin} label={t("shift.venue")}>
              <span className="block">{event.venueName}</span>
              {event.venueAddress && (
                <span className="text-muted-foreground block text-sm font-normal">
                  {event.venueAddress}
                </span>
              )}
              <a
                href={venueMapHref(event)}
                target="_blank"
                rel="noreferrer"
                className="text-primary mt-0.5 -mb-1 inline-flex min-h-11 items-center gap-1 text-sm font-semibold underline underline-offset-4"
              >
                {t("shift.openMap")}
                <ArrowRight className="size-4" aria-hidden />
              </a>
            </InfoRow>
            <InfoRow icon={Bus} label={t("shift.drop")} emphasis>
              {event.dropNote ?? (
                <span className="text-attn font-semibold">{t("shift.dropNone")}</span>
              )}
            </InfoRow>
            {event.dressCode && (
              <InfoRow icon={Shirt} label={t("shift.dressCode")}>
                {event.dressCode}
              </InfoRow>
            )}
            {event.notes && (
              <InfoRow icon={NotebookText} label={t("shift.notes")}>
                <span className="whitespace-pre-line">{event.notes}</span>
              </InfoRow>
            )}
          </div>
        </article>

        {/* Priority window */}
        {eligibility.opensForEveryoneAt && !closedKey && (
          <div className="border-turmeric bg-turmeric/15 flex gap-3 rounded-2xl border p-4">
            <Sparkles className="text-turmeric-ink mt-0.5 size-5 shrink-0" aria-hidden />
            <div>
              <p className="text-turmeric-ink font-semibold">{t("shift.priorityTitle")}</p>
              <p className="text-[0.95rem]">{t("shift.priorityBody")}</p>
              <p className="mt-1 font-bold">
                {t("shift.opensForEveryoneAt", {
                  time: formatTime(eligibility.opensForEveryoneAt, locale),
                })}
              </p>
            </div>
          </div>
        )}

        {showRoles && (
          <a
            href="#roles"
            className="bg-leaf-soft border-primary/25 text-secondary-foreground sticky bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-20 flex min-h-13 flex-wrap items-center justify-between gap-x-2 rounded-2xl border px-4 py-2 shadow-[var(--shadow-lift)]"
          >
            <h2 id="roles-title" className="text-base leading-snug font-semibold">
              {t("shift.roles")}
            </h2>
            <span className="tabular inline-flex shrink-0 items-center gap-1.5 font-bold">
              {payRange}
              <ChevronDown className="size-5" aria-hidden />
            </span>
          </a>
        )}
      </div>

      {closedKey && (
        <div
          role="status"
          className={cn(
            "flex items-center gap-3 rounded-2xl border p-4 font-semibold",
            closedTone === "bad" && "border-bad/30 bg-bad-soft text-bad",
            closedTone === "wait" && "border-wait/30 bg-wait-soft text-wait",
            closedTone === "gone" && "border-gone/20 bg-gone-soft text-gone",
          )}
        >
          <ClosedIcon className="size-5 shrink-0" aria-hidden />
          {t(closedKey)}
        </div>
      )}

      {showRoles && eligibility.canClaim && (
        <ResumeClaim
          code={event.code}
          roles={data.roles.map((r) => ({ id: r.id, name: r.name, isFull: r.isFull }))}
        />
      )}

      {showRoles && (
        <section id="roles" aria-labelledby="roles-title" className="-mt-2 scroll-mt-3 space-y-3">
          <p className="text-muted-foreground text-[0.95rem]">
            {eligibility.reason === "UNAUTHENTICATED" && <>{t("shift.loginHint")} </>}
            {now < event.reconfirmAt.getTime() &&
              t("shift.reconfirmNote", {
                time: `${formatDate(event.reconfirmAt, locale)}, ${formatTime(event.reconfirmAt, locale)}`,
              })}
          </p>
          {notYetOpen && (
            <p className="text-muted-foreground text-[0.95rem]">
              {t("shift.opensAt", { time: formatTime(event.opensAt, locale) })}
            </p>
          )}
          <ul className="space-y-3">
            {data.roles.map((r) => {
              const left = Math.max(0, r.headcount - r.filled);
              return (
                <li
                  key={r.id}
                  id={`role-${r.id}`}
                  className="bg-card scroll-mt-3 rounded-2xl border p-4 shadow-[var(--shadow-card)]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-lg font-semibold break-words">{r.name}</h3>
                      <p className="text-muted-foreground text-sm font-medium">
                        {t("shift.filled", { filled: r.filled, total: r.headcount })}
                      </p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="font-display tabular text-2xl leading-tight font-bold">
                        {t("shift.pay", { amount: r.payPerHead })}
                      </p>
                      <p className="text-muted-foreground text-xs font-semibold">
                        {t("shift.perHead")}
                      </p>
                    </div>
                  </div>
                  <FillMeter filled={r.filled} total={r.headcount} className="mt-3" />
                  <p
                    className={cn(
                      "mt-1.5 text-sm font-semibold",
                      r.isFull ? "text-wait" : "text-primary",
                    )}
                  >
                    {r.isFull ? (
                      <>
                        {t("shift.full")}
                        {" · "}
                        {t("shift.waitlistNext", { position: r.waitlisted + 1 })}
                      </>
                    ) : (
                      t("shift.spotsLeft", { count: left })
                    )}
                  </p>
                  <div className="mt-3">
                    {eligibility.reason === "UNAUTHENTICATED" ? (
                      <IntentLink
                        href={`/login?next=${encodeURIComponent(here)}`}
                        code={event.code}
                        roleId={r.id}
                        waitlist={r.isFull}
                        className={cn(
                          buttonVariants({
                            size: "lg",
                            variant: r.isFull ? "outline" : "default",
                          }),
                          "w-full",
                        )}
                      >
                        {r.isFull ? t("shift.joinWaitlist") : t("shift.imIn")}
                      </IntentLink>
                    ) : eligibility.reason === "NEEDS_ONBOARDING" ? (
                      <IntentLink
                        href={`/onboarding?next=${encodeURIComponent(here)}`}
                        code={event.code}
                        roleId={r.id}
                        waitlist={r.isFull}
                        className={cn(
                          buttonVariants({ size: "lg", variant: r.isFull ? "outline" : "default" }),
                          "w-full",
                        )}
                      >
                        {r.isFull ? t("shift.joinWaitlist") : t("shift.imIn")}
                      </IntentLink>
                    ) : priorityBlocked && eligibility.opensForEveryoneAt ? (
                      <p className="border-wait/35 bg-wait-soft text-wait flex min-h-13 items-center justify-center gap-2 rounded-xl border border-dashed px-4 py-2 text-center font-semibold">
                        <Clock className="size-5 shrink-0" aria-hidden />
                        {t("shift.opensForEveryoneAt", {
                          time: formatTime(eligibility.opensForEveryoneAt, locale),
                        })}
                      </p>
                    ) : eligibility.canClaim ? (
                      <ClaimButton
                        roleId={r.id}
                        label={r.isFull ? t("shift.joinWaitlist") : t("shift.imIn")}
                        variant={r.isFull ? "outline" : "default"}
                      />
                    ) : (
                      eligibility.reason &&
                      !notYetOpen && (
                        <p className="text-muted-foreground text-sm">
                          {t(`errors.${eligibility.reason}`)}
                        </p>
                      )
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

/** Panel colour for the "you already have a claim" banner, by chip. */
const BOOKED_TONE: Partial<Record<ChipStatus, string>> = {
  CONFIRMED: "border-ok/30 bg-ok-soft hover:border-ok/60",
  RECONFIRMED: "border-ok/30 bg-ok-soft hover:border-ok/60",
  CHECKED_IN: "border-info/30 bg-info-soft hover:border-info/60",
  FLAGGED: "border-attn/40 bg-attn-soft border-dashed hover:border-attn/70",
  NEEDS_RECONFIRM: "border-attn/40 bg-attn-soft border-dashed hover:border-attn/70",
  WAITLISTED: "border-wait/30 bg-wait-soft hover:border-wait/60",
  RELEASED: "border-gone/25 bg-gone-soft hover:border-gone/50",
  CANCELLED: "border-gone/25 bg-gone-soft hover:border-gone/50",
  NO_SHOW: "border-bad/30 bg-bad-soft hover:border-bad/60",
};
