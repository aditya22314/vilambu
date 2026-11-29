import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowRight, CalendarHeart, LayoutDashboard } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { SectionTitle } from "@/components/page-header";
import { ScoreBadge } from "@/components/score-badge";
import { buttonVariants } from "@/components/ui/button";
import { displayPhone } from "@/lib/format";
import { cn } from "@/lib/utils";
import { prisma } from "@/server/db";
import { requireWorkerOrRedirect } from "@/server/auth/session";
import { getMyShifts } from "@/server/queries/me";
import { AccountActions } from "./_components/account-actions";
import { NotificationPrompt } from "./_components/notification-prompt";
import { ShiftListItem } from "./_components/shift-list-item";

export const metadata: Metadata = { title: "My shifts" };

export default async function MePage() {
  const user = await requireWorkerOrRedirect("/me");
  const [t, locale] = [await getTranslations(), await getLocale()];
  const data = await getMyShifts(prisma, user.id);
  const p = data.profile;
  // eslint-disable-next-line react-hooks/purity -- request-time render
  const now = Date.now();
  const area = p?.area ? t(`onboarding.${p.area as "Kannur"}`) : null;

  return (
    <div className="space-y-7">
      {/* Profile + score */}
      <section className="bg-card rounded-3xl border p-5 shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-4">
          <span
            aria-hidden
            className="bg-leaf-veins font-display inline-flex size-14 shrink-0 items-center justify-center rounded-2xl text-2xl font-bold text-white"
          >
            {(user.name ?? "?").trim().charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-2xl font-semibold">
              {t("me.hello", { name: user.name ?? "" })}
            </h1>
            {area && <p className="text-muted-foreground text-sm">{area}</p>}
          </div>
        </div>
        <div className="bg-paper mt-4 rounded-2xl border p-4">
          <div className="flex items-center justify-between gap-3">
            <span className="font-semibold">{t("me.score")}</span>
            <ScoreBadge score={p?.score} size="lg" />
          </div>
          <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
            {(
              [
                ["attended", p?.attended ?? 0],
                ["noShows", p?.noShow ?? 0],
                ["lateDrops", p?.lateDrop ?? 0],
              ] as const
            ).map(([k, v]) => (
              <div key={k} className="bg-card rounded-xl border px-1 py-2">
                <dd className="font-display tabular text-xl font-bold">{v}</dd>
                <dt className="text-muted-foreground text-xs font-semibold">{t(`me.${k}`)}</dt>
              </div>
            ))}
          </dl>
          <p className="text-muted-foreground mt-3 text-sm">
            {p?.isNew ? t("me.scoreNewHint") : t("me.scoreHint")}
          </p>
        </div>
      </section>

      <NotificationPrompt />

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
