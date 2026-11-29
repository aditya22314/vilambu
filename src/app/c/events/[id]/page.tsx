import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import {
  Ban,
  Clock,
  Download,
  ExternalLink,
  Flag,
  MapPin,
  PauseCircle,
  Pencil,
  Send,
} from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { StatusChip } from "@/components/status-chip";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatLongDate } from "@/lib/format";
import { toLocale } from "@/lib/i18n/config";
import { formatDate, formatTime } from "@/lib/time";
import { cn } from "@/lib/utils";
import { prisma } from "@/server/db";
import { requireUserOrRedirect } from "@/server/auth/session";
import { isAppError } from "@/server/errors";
import { getEventRoster } from "@/server/queries/caterer";
import { PauseResumeButton } from "./_components/event-actions";
import { RosterView } from "./_components/roster-view";
import { ShareSheet } from "./_components/share-sheet";
import type { RosterRole } from "./_components/types";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("nav");
  return { title: t("events") };
}

export default async function RosterPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ share?: string }>;
}) {
  const { id } = await params;
  const { share } = await searchParams;
  const user = await requireUserOrRedirect(`/c/events/${id}`);
  const locale = toLocale(await getLocale());
  const data = await getEventRoster(prisma, user.id, id, locale).catch((e) => {
    if (isAppError(e) && (e.code === "FORBIDDEN" || e.code === "NOT_FOUND")) return null;
    throw e;
  });
  if (!data) notFound();
  const t = await getTranslations();
  const { event } = data;
  const member = user.memberships.find((m) => m.catererId === event.catererId);
  const isOwner = member?.role === "OWNER";
  const renderedAt = new Date().getTime();
  const editable =
    isOwner &&
    (event.status === "OPEN" || event.status === "CLOSED") &&
    renderedAt < event.endAt.getTime();
  const roles = JSON.parse(JSON.stringify(data.roles)) as RosterRole[];

  return (
    <div className="space-y-5">
      <PageHeader
        back={{ href: `/c?caterer=${event.catererId}`, label: t("nav.events") }}
        title={event.title}
        description={
          <span className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:gap-x-4">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="size-4" aria-hidden />
              <span>
                {formatLongDate(event.reportAt, locale)} ·{" "}
                <span className="whitespace-nowrap">
                  {formatTime(event.reportAt, locale)}–{formatTime(event.endAt, locale)}
                </span>
              </span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="size-4" aria-hidden />
              {event.venueName}
            </span>
          </span>
        }
        actions={
          <StatusChip
            status={event.status}
            size="lg"
            eventCancelled={event.status === "CANCELLED"}
          />
        }
        className="mb-3"
      />

      {/* Action bar */}
      <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap [&>*]:max-sm:text-sm">
        {(event.status === "OPEN" || event.status === "CLOSED") && (
          <ShareSheet
            share={data.share}
            defaultOpen={share === "1"}
            trigger={
              <Button size="lg" className="col-span-2 max-sm:text-base!">
                <Send aria-hidden />
                {t("roster.share")}
              </Button>
            }
          />
        )}
        {editable && (
          <Link
            href={`/c/events/${event.id}/edit`}
            className={buttonVariants({ variant: "outline" })}
          >
            <Pencil aria-hidden />
            {t("roster.edit")}
          </Link>
        )}
        {(event.status === "OPEN" || event.status === "CLOSED") && (
          <PauseResumeButton eventId={event.id} open={event.status === "OPEN"} />
        )}
        <a href={data.exportUrl} download className={buttonVariants({ variant: "outline" })}>
          <Download aria-hidden />
          {t("roster.exportCsv")}
        </a>
        <Link
          href={`/s/${event.code}`}
          target="_blank"
          className={cn(buttonVariants({ variant: "outline" }), "tabular")}
        >
          <ExternalLink aria-hidden />
          <span className="flex flex-col items-start leading-tight">
            <span>{t("roster.shiftPage")}</span>
            <span className="text-muted-foreground text-xs tracking-wide">{event.code}</span>
          </span>
        </Link>
      </div>

      {event.status === "CANCELLED" && (
        <Banner tone="bad" icon={<Ban className="size-5" aria-hidden />}>
          {t("roster.cancelledBanner")}
        </Banner>
      )}
      {event.status === "COMPLETED" && (
        <Banner tone="gone" icon={<Flag className="size-5" aria-hidden />}>
          {t("roster.completedBanner", { date: formatDate(data.correctionDeadline, locale) })}
        </Banner>
      )}
      {event.status === "CLOSED" && (
        <Banner tone="wait" icon={<PauseCircle className="size-5" aria-hidden />}>
          {t("roster.pausedBanner")}
        </Banner>
      )}

      <RosterView
        meta={{
          eventId: event.id,
          reportAt: event.reportAt.toISOString(),
          endAt: event.endAt.toISOString(),
          correctionDeadline: data.correctionDeadline.toISOString(),
          isOwner,
        }}
        initialRoles={roles}
        initialStatus={event.status}
        renderedAt={renderedAt}
      />
    </div>
  );
}

function Banner({
  tone,
  icon,
  children,
}: {
  tone: "bad" | "gone" | "wait";
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <p
      className={cn(
        "flex items-center gap-2 rounded-2xl border p-3.5 font-semibold",
        tone === "bad" && "border-bad/30 bg-bad-soft text-bad",
        tone === "gone" && "border-gone/20 bg-gone-soft text-gone",
        tone === "wait" && "border-wait/30 bg-wait-soft text-wait",
      )}
    >
      {icon}
      {children}
    </p>
  );
}
