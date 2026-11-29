import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowRight, BellRing, CalendarHeart, LayoutDashboard, MapPinCheck } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { SectionTitle } from "@/components/page-header";
import { ScoreBadge } from "@/components/score-badge";
import { buttonVariants } from "@/components/ui/button";
import { claimChip } from "@/lib/claim-ui";
import { displayPhone } from "@/lib/format";
import { formatTime } from "@/lib/time";
import { wasPromoted } from "@/lib/promotion";
import { cn } from "@/lib/utils";
import { prisma } from "@/server/db";
import { getCurrentUser, requireWorkerOrRedirect } from "@/server/auth/session";
import { getMyShifts } from "@/server/queries/me";
import { checkInWindow } from "@/server/services/checkin";
import { AccountActions } from "./_components/account-actions";
import { NotificationPrompt } from "./_components/notification-prompt";
import { ShiftListItem } from "./_components/shift-list-item";

export const metadata: Metadata = { title: "My shifts" };

export default async function MePage() {
  // Owners/captains without a worker profile: "My shifts" means their dashboard.
  const current = await getCurrentUser();
  if (current && !current.worker && current.memberships.length > 0) redirect("/c");
  const user = await requireWorkerOrRedirect("/me");
  const [t, locale] = [await getTranslations(), await getLocale()];
  const data = await getMyShifts(prisma, user.id);
  const p = data.profile;
  // eslint-disable-next-line react-hooks/purity -- request-time render
  const now = Date.now();
  const area = p?.area ? t(`onboarding.${p.area as "Kannur"}`) : null;
  // The one thing to do right now, if any: reply to "still coming?" or tap "I've arrived".
  const todo = data.upcoming
    .map((c) => {
      if (c.event.status === "CANCELLED") return null;
      if (claimChip(c, now) === "NEEDS_RECONFIRM") return { kind: "reply" as const, c };
      const w = checkInWindow(c.event);
      const holding = c.status === "CONFIRMED" || c.status === "RECONFIRMED";
      if (holding && now >= w.opensAt.getTime() && now <= w.closesAt.getTime())
        return { kind: "arrive" as const, c };
      return null;
    })
    .filter((x) => x !== null)
    .slice(0, 2);

  return (
    <div className="space-y-7">
      {todo.length > 0 && (
        <div className="space-y-3">
          {todo.map(({ kind, c }) => (
            <Link
              key={c.id}
              href={`/me/claims/${c.id}`}
              className={cn(
                "flex gap-3 rounded-2xl border p-4 shadow-[var(--shadow-card)]",
                kind === "reply"
                  ? "border-attn/45 bg-attn-soft border-dashed"
                  : "border-info/30 bg-info-soft",
              )}
            >
              <span
                className={cn(
                  "inline-flex size-10 shrink-0 items-center justify-center rounded-full text-white",
                  kind === "reply" ? "bg-attn" : "bg-info",
                )}
              >
                {kind === "reply" ? (
                  <BellRing className="size-5" aria-hidden />
                ) : (
                  <MapPinCheck className="size-5" aria-hidden />
                )}
              </span>
              <span className="min-w-0 flex-1 space-y-1">
                <span className="block font-semibold">
                  {kind === "reply"
                    ? wasPromoted(c)
                      ? t("me.todoSpotOpenedTitle", { title: c.event.title })
                      : t("me.todoReplyTitle", { title: c.event.title })
                    : t("me.todoArriveTitle", { venue: c.event.venueName })}
                </span>
                <span className="block text-[0.95rem]">
                  {kind === "reply" && c.reconfirmDeadline
                    ? t(wasPromoted(c) ? "claim.spotOpenedBody" : "claim.stillComingBody", {
                        time: formatTime(c.reconfirmDeadline, locale),
                      })
                    : t("claim.arriveBody")}
                </span>
                <span className={cn(buttonVariants({ size: "default" }), "mt-2 w-full sm:w-auto")}>
                  {kind === "reply" ? t("me.todoReply") : t("me.arrived")}
                  <ArrowRight aria-hidden />
                </span>
              </span>
            </Link>
          ))}
        </div>
      )}

      {/* Profile + score */}
      <section className="bg-card @container rounded-3xl border p-5 shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-4">
          <span
            aria-hidden
            className="bg-leaf-veins font-display inline-flex size-14 shrink-0 items-center justify-center rounded-2xl text-2xl font-bold text-white"
          >
            {(user.name ?? "?").trim().charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-semibold break-words @max-[17rem]:text-xl">
              {t("me.hello", { name: user.name ?? "" })}
            </h1>
            {area && <p className="text-muted-foreground text-sm">{area}</p>}
          </div>
        </div>
        <div className="bg-paper mt-4 rounded-2xl border p-4">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
            <span className="min-w-0 font-semibold">{t("me.score")}</span>
            <ScoreBadge score={p?.score} size="lg" />
          </div>
          {/* Three tiles; on a very narrow card (large system font) they become label · value rows
              so Malayalam labels never break mid-word. */}
          <dl className="mt-3 grid grid-cols-3 gap-2 text-center @max-[16rem]:grid-cols-1 @max-[16rem]:text-left">
            {(
              [
                ["attended", p?.attended ?? 0],
                ["noShows", p?.noShow ?? 0],
                ["lateDrops", p?.lateDrop ?? 0],
              ] as const
            ).map(([k, v]) => (
              <div
                key={k}
                className="bg-card flex min-w-0 flex-col-reverse rounded-xl border px-1.5 py-2 @max-[16rem]:flex-row @max-[16rem]:items-center @max-[16rem]:justify-between @max-[16rem]:gap-3 @max-[16rem]:px-3"
              >
                <dt className="text-muted-foreground text-xs leading-snug font-semibold">
                  {t(`me.${k}`)}
                </dt>
                <dd className="font-display tabular text-xl font-bold">{v}</dd>
              </div>
            ))}
          </dl>
          <p className="text-muted-foreground mt-3 text-sm">
            {p?.isNew ? t("me.scoreNewHint") : t("me.scoreHint")}
          </p>
        </div>
      </section>

      <section>
        <SectionTitle count={data.upcoming.length}>{t("me.upcoming")}</SectionTitle>
        {data.upcoming.length === 0 ? (
          <EmptyState
            icon={CalendarHeart}
            title={t("me.noUpcoming")}
            body={t("me.noUpcomingHint")}
          />
        ) : (
          <ul className="space-y-3">
            {data.upcoming.map((c) => (
              <li key={c.id}>
                <ShiftListItem claim={c} locale={locale} now={now} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <NotificationPrompt />

      <section>
        <SectionTitle count={data.past.length}>{t("me.past")}</SectionTitle>
        {data.past.length === 0 ? (
          <p className="text-muted-foreground text-[0.95rem]">{t("me.noPast")}</p>
        ) : (
          <ul className="space-y-2">
            {data.past.slice(0, 20).map((c) => (
              <li key={c.id}>
                <ShiftListItem claim={c} locale={locale} now={now} muted />
              </li>
            ))}
          </ul>
        )}
      </section>

      {user.memberships.length > 0 ? (
        <Link
          href="/c"
          className={cn(
            buttonVariants({ variant: "secondary", size: "lg" }),
            "w-full justify-between",
          )}
        >
          <span className="inline-flex items-center gap-2">
            <LayoutDashboard aria-hidden />
            {t("me.catererDashboard")}
          </span>
          <ArrowRight aria-hidden />
        </Link>
      ) : (
        <p className="text-muted-foreground text-center text-sm">
          {t("me.areCaterer")}{" "}
          <Link
            href="/c/signup"
            className="text-primary font-semibold underline underline-offset-4"
          >
            {t("me.areCatererLink")}
          </Link>
        </p>
      )}

      <section className="space-y-3">
        <SectionTitle>{t("me.account")}</SectionTitle>
        <p className="text-muted-foreground text-sm">
          {t("me.accountNote", { phone: displayPhone(user.phone) })}
        </p>
        <AccountActions />
      </section>
    </div>
  );
}
