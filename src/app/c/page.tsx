import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { CalendarPlus, Info, Plus } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader, SectionTitle } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { prisma } from "@/server/db";
import { requireUserOrRedirect } from "@/server/auth/session";
import { getCatererDashboard, pickCatererId } from "@/server/queries/caterer";
import { EventCard } from "./_components/event-card";
import { PlanBanner } from "./_components/plan-banner";
import { formatDate, formatTime } from "@/lib/time";
import { StatusChip } from "@/components/status-chip";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("events") };
}

export default async function CatererHome({
  searchParams,
}: {
  searchParams: Promise<{ caterer?: string }>;
}) {
  const user = await requireUserOrRedirect("/c");
  const catererId = pickCatererId(user.memberships, (await searchParams).caterer);
  if (!catererId) redirect("/c/signup");
  const data = await getCatererDashboard(prisma, user.id, catererId);
  const [t, locale] = [await getTranslations(), await getLocale()];
  const isOwner = data.role === "OWNER";
  const q = `?caterer=${catererId}`;
  const newEventHref = `/c/events/new${q}`;
  const canCreate = isOwner && data.plan.canCreateEvents;
  // eslint-disable-next-line react-hooks/purity -- request-time render
  const now = Date.now();

  return (
    <div className="space-y-6">
      {user.memberships.length > 1 && (
        <nav className="flex gap-2 overflow-x-auto pb-1" aria-label="Caterers">
          {user.memberships.map((m) => (
            <Link
              key={m.catererId}
              href={`/c?caterer=${m.catererId}`}
              aria-current={m.catererId === catererId ? "page" : undefined}
              className={cn(
                "inline-flex h-10 items-center rounded-full border px-4 text-sm font-semibold whitespace-nowrap",
                m.catererId === catererId
                  ? "border-primary bg-leaf-soft text-secondary-foreground"
                  : "bg-card hover:bg-accent",
              )}
            >
              {m.caterer.name}
            </Link>
          ))}
        </nav>
      )}

      <PageHeader
        title={data.caterer.name}
        description={`${data.caterer.area} · ${data.caterer.district}`}
        actions={
          canCreate ? (
            <Link
              href={newEventHref}
              className={cn(buttonVariants({ size: "lg" }), "max-sm:hidden")}
            >
              <Plus aria-hidden />
              {t("caterer.newEvent")}
            </Link>
          ) : undefined
        }
        className="mb-0"
      />

      <PlanBanner
        plan={data.plan}
        locale={locale}
        isOwner={isOwner}
        billingHref={`/c/settings${q}#billing`}
      />

      {!isOwner && (
        <p className="text-muted-foreground flex items-start gap-2 text-sm">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          {t("caterer.supervisorNote")}
        </p>
      )}

      <section>
        <SectionTitle count={data.upcoming.length}>{t("caterer.upcoming")}</SectionTitle>
        {data.upcoming.length === 0 ? (
          <EmptyState
            icon={CalendarPlus}
            title={t("caterer.noEvents")}
            body={
              isOwner && !data.plan.canCreateEvents
                ? t("caterer.noEventsExpiredHint")
                : t("caterer.noEventsHint")
            }
            action={
              canCreate ? (
                <Link href={newEventHref} className={buttonVariants({ size: "lg" })}>
                  <Plus aria-hidden />
                  {t("caterer.newEvent")}
                </Link>
              ) : undefined
            }
          />
        ) : (
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.upcoming.map((e) => (
              <li key={e.id} className="contents">
                <EventCard e={e} locale={locale} now={now} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <SectionTitle count={data.past.length}>{t("caterer.past")}</SectionTitle>
        {data.past.length === 0 ? (
          <p className="text-muted-foreground text-[0.95rem]">{t("caterer.noPastEvents")}</p>
        ) : (
          <ul className="bg-card divide-y rounded-2xl border">
            {data.past.slice(0, 30).map((e) => (
              <li key={e.id}>
                <Link
                  href={`/c/events/${e.id}`}
                  className="hover:bg-accent/50 flex min-h-14 items-center gap-3 px-4 py-2.5 first:rounded-t-2xl last:rounded-b-2xl"
                >
                  <span className="text-muted-foreground tabular hidden w-28 shrink-0 text-sm font-semibold sm:block">
                    {formatDate(e.reportAt, locale)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 leading-snug font-medium">{e.title}</span>
                    <span className="text-muted-foreground tabular text-sm font-semibold sm:hidden">
                      {formatDate(e.reportAt, locale)} · {e.filled}/{e.total}
                    </span>
                  </span>
                  <span className="text-muted-foreground tabular hidden text-sm sm:inline">
                    {formatTime(e.reportAt, locale)}
                  </span>
                  <span className="tabular hidden text-sm font-semibold sm:inline">
                    {e.filled}/{e.total}
                  </span>
                  <StatusChip
                    status={e.status}
                    size="sm"
                    eventCancelled={e.status === "CANCELLED"}
                  />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Mobile: floating "New event". Sticky (not fixed): it floats while the lists scroll, then
          rests after them, so it never covers the last row or the footer links. */}
      {canCreate && (
        <div className="pointer-events-none sticky bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 flex justify-end sm:hidden">
          <Link
            href={newEventHref}
            className={cn(
              buttonVariants({ size: "lg" }),
              "pointer-events-auto rounded-full shadow-[var(--shadow-lift)]",
            )}
          >
            <Plus aria-hidden />
            {t("caterer.newEvent")}
          </Link>
        </div>
      )}
    </div>
  );
}
