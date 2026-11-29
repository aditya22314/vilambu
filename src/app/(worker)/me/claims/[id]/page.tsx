import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import {
  ArrowRight,
  Building2,
  Bus,
  Clock,
  Hourglass,
  IndianRupee,
  MapPin,
  NotebookText,
  Shirt,
  TriangleAlert,
  UtensilsCrossed,
} from "lucide-react";
import { ActionButton } from "@/components/action-button";
import { DateTile } from "@/components/date-tile";
import { InfoRow } from "@/components/info-row";
import { PageHeader } from "@/components/page-header";
import { StatusChip } from "@/components/status-chip";
import { claimChip } from "@/lib/claim-ui";
import { formatDistance, formatLongDate, venueMapHref } from "@/lib/format";
import { addHours, formatDate, formatTime, HOUR } from "@/lib/time";
import { wasPromoted } from "@/lib/promotion";
import { prisma } from "@/server/db";
import { requireUserOrRedirect } from "@/server/auth/session";
import { cancelClaimAction, reconfirmAction } from "@/server/actions/worker";
import { getClaimDetail } from "@/server/queries/me";
import { NotificationPrompt } from "../../_components/notification-prompt";
import { CheckInButton } from "./check-in-button";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("claim");
  return { title: t("details") };
}

export default async function ClaimPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUserOrRedirect(`/me/claims/${id}`);
  const detail = await getClaimDetail(prisma, user.id, id);
  if (!detail) notFound();
  const [t, locale] = [await getTranslations(), await getLocale()];
  const { claim, actions } = detail;
  const e = claim.event;
  // eslint-disable-next-line react-hooks/purity -- request-time render
  const now = Date.now();
  const chip = claimChip(claim, now);
  const eventCancelled = e.status === "CANCELLED";
  const confirmedLike = claim.status === "CONFIRMED" || claim.status === "RECONFIRMED";
  const lateCancel =
    confirmedLike && now >= new Date(e.reportAt).getTime() - e.reconfirmLeadHours * HOUR;

  const reconfirmAt = addHours(e.reportAt, -e.reconfirmLeadHours);
  const promoted = wasPromoted(claim);
  const statusBody = eventCancelled
    ? t("claim.eventCancelledBody")
    : claim.status === "CHECKED_IN"
      ? claim.checkInFlagged
        ? t("claim.flaggedBody")
        : claim.checkedInAt
          ? t("claim.checkedInAt", { time: formatTime(claim.checkedInAt, locale) })
          : t("me.checkedIn")
      : claim.status === "RELEASED"
        ? t("claim.releasedBody")
        : claim.status === "CANCELLED"
          ? t("claim.cancelledBody")
          : claim.status === "NO_SHOW"
            ? t("claim.noShowBody")
            : claim.status === "RECONFIRMED"
              ? t("claim.reconfirmedBody")
              : claim.status === "CONFIRMED" && !actions.canReconfirm
                ? t("claim.confirmedBody", {
                    time: `${formatDate(reconfirmAt, locale)}, ${formatTime(reconfirmAt, locale)}`,
                  })
                : null;

  return (
    <div className="space-y-5">
      <PageHeader
        back={{ href: "/me", label: t("claim.backToShifts") }}
        title={e.title}
        description={e.caterer.name}
      />

      {/* Status */}
      <section className="bg-card space-y-3 rounded-2xl border p-4 shadow-[var(--shadow-card)]">
        {eventCancelled ? (
          <StatusChip status="CANCELLED" eventCancelled size="lg" />
        ) : (
          <StatusChip
            status={chip}
            size="lg"
            label={
              chip === "NEEDS_RECONFIRM" && claim.reconfirmDeadline
                ? t("me.confirmBy", { time: formatTime(claim.reconfirmDeadline, locale) })
                : undefined
            }
          />
        )}
        {detail.waitlistPosition && !eventCancelled && (
          <div className="flex gap-3">
            <Hourglass className="text-wait mt-1 size-5 shrink-0" aria-hidden />
            <div>
              <p className="text-lg font-semibold">
                {t("claim.waitlistPosition", { position: detail.waitlistPosition })}
              </p>
              <p className="text-muted-foreground text-[0.95rem]">{t("claim.waitlistBody")}</p>
            </div>
          </div>
        )}
        {statusBody && <p className="text-[0.98rem]">{statusBody}</p>}
      </section>

      {/* Reconfirm */}
      {actions.canReconfirm && claim.reconfirmDeadline && (
        <section className="border-attn/50 bg-attn-soft space-y-3 rounded-2xl border-2 p-4">
          <h2 className="text-xl font-semibold">
            {promoted ? t("claim.spotOpenedTitle") : t("claim.stillComingTitle")}
          </h2>
          <p className="text-[0.98rem]">
            {t(promoted ? "claim.spotOpenedBody" : "claim.stillComingBody", {
              time: formatTime(claim.reconfirmDeadline, locale),
            })}
          </p>
          <ActionButton
            size="xl"
            className="w-full"
            action={reconfirmAction.bind(null, { claimId: claim.id, coming: true })}
            successMessage={t("claim.reconfirmedToast")}
          >
            {t("me.reconfirmYes")}
          </ActionButton>
          <ActionButton
            size="lg"
            variant="danger"
            className="w-full"
            action={reconfirmAction.bind(null, { claimId: claim.id, coming: false })}
            successMessage={t("claim.declinedToast")}
            confirm={{
              title: t("claim.declineTitle"),
              description: t("claim.declineBody"),
              confirmLabel: t("claim.declineConfirm"),
              destructive: true,
            }}
          >
            {t("me.reconfirmNo")}
          </ActionButton>
        </section>
      )}

      {/* Reminders: the "Still coming?" question arrives as a notification */}
      {((claim.status === "CONFIRMED" && !actions.canReconfirm && now < reconfirmAt.getTime()) ||
        claim.status === "WAITLISTED") &&
        !eventCancelled &&
        now < new Date(e.reportAt).getTime() && <NotificationPrompt />}

      {/* Check-in */}
      {actions.canCheckIn && (
        <section className="border-info/30 bg-info-soft space-y-3 rounded-2xl border p-4">
          <h2 className="text-xl font-semibold">{t("claim.arriveTitle")}</h2>
          <p className="text-[0.95rem]">{t("claim.arriveBody")}</p>
          <CheckInButton claimId={claim.id} />
        </section>
      )}
      {actions.canRetryCheckIn && (
        <section className="border-attn/40 bg-attn-soft space-y-3 rounded-2xl border border-dashed p-4">
          <h2 className="text-lg font-semibold">{t("claim.retryTitle")}</h2>
          <p className="text-[0.95rem]">
            {claim.checkInDistanceM != null
              ? t("claim.retryBodyFar", { distance: formatDistance(claim.checkInDistanceM) })
              : t("claim.retryBodyNoGps")}
          </p>
          <CheckInButton claimId={claim.id} retry />
        </section>
      )}
      {!actions.canCheckIn &&
        confirmedLike &&
        !eventCancelled &&
        now < actions.checkInOpensAt.getTime() && (
          <p className="text-muted-foreground flex items-center gap-2 text-sm font-semibold">
            <Clock className="size-4" aria-hidden />
            {t("claim.checkInOpensAt", {
              time: `${formatDate(actions.checkInOpensAt, locale)}, ${formatTime(actions.checkInOpensAt, locale)}`,
            })}
          </p>
        )}

      {/* Details */}
      <section className="bg-card space-y-4 rounded-2xl border p-4 shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-3">
          <DateTile date={e.reportAt} locale={locale} />
          <div>
            <p className="font-semibold">{formatLongDate(e.reportAt, locale)}</p>
            <p className="tabular text-lg font-bold">
              {formatTime(e.reportAt, locale)} – {formatTime(e.endAt, locale)}
            </p>
            <p className="text-muted-foreground text-xs font-semibold">
              {t("shift.report")} – {t("shift.ends")}
            </p>
          </div>
        </div>
        <InfoRow icon={UtensilsCrossed} label={t("claim.role")}>
          {claim.role.name}
        </InfoRow>
        <InfoRow icon={IndianRupee} label={t("claim.pay")}>
          ₹{claim.role.payPerHead}{" "}
          <span className="text-muted-foreground text-sm font-normal">· {t("claim.payNote")}</span>
        </InfoRow>
        <InfoRow icon={MapPin} label={t("shift.venue")}>
          <span className="block">{e.venueName}</span>
          {e.venueAddress && (
            <span className="text-muted-foreground block text-sm font-normal">
              {e.venueAddress}
            </span>
          )}
          <a
            href={venueMapHref(e)}
            target="_blank"
            rel="noreferrer"
            className="text-primary mt-0.5 -mb-1 inline-flex min-h-11 items-center gap-1 text-sm font-semibold underline underline-offset-4"
          >
            {t("shift.openMap")}
            <ArrowRight className="size-4" aria-hidden />
          </a>
        </InfoRow>
        <InfoRow icon={Bus} label={t("shift.drop")} emphasis>
          {e.dropNote ?? t("shift.dropNone")}
        </InfoRow>
        {e.dressCode && (
          <InfoRow icon={Shirt} label={t("shift.dressCode")}>
            {e.dressCode}
          </InfoRow>
        )}
        {e.notes && (
          <InfoRow icon={NotebookText} label={t("shift.notes")}>
            <span className="whitespace-pre-line">{e.notes}</span>
          </InfoRow>
        )}
        <InfoRow icon={Building2} label={t("claim.caterer")}>
          {e.caterer.name}
        </InfoRow>
        <Link
          href={`/s/${e.code}`}
          className="text-primary inline-flex min-h-11 items-center gap-1 text-sm font-semibold underline underline-offset-4"
        >
          {t("claim.openShiftPage")}
          <ArrowRight className="size-4" aria-hidden />
        </Link>
      </section>

      {/* Cancel */}
      {actions.canCancel && !actions.canReconfirm && (
        <section className="space-y-2 pt-2">
          <p className="text-muted-foreground text-center text-sm">{t("claim.cantCome")}</p>
          <ActionButton
            variant="danger"
            className="w-full"
            action={cancelClaimAction.bind(null, { claimId: claim.id })}
            successMessage={t("claim.cancelledToast")}
            confirm={{
              title: t("claim.cancelTitle"),
              description: (
                <div className="space-y-2">
                  <p>{t("claim.cancelBody")}</p>
                  {!lateCancel && <p>{t("claim.cancelEarlyNote")}</p>}
                  {lateCancel && (
                    <p className="border-attn/40 bg-attn-soft text-attn flex gap-2 rounded-xl border p-3 font-semibold">
                      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                      {t("claim.cancelLateWarning", { hours: e.reconfirmLeadHours })}
                    </p>
                  )}
                </div>
              ),
              confirmLabel: t("claim.cancelConfirm"),
              destructive: true,
            }}
          >
            {t("me.cancelShift")}
          </ActionButton>
        </section>
      )}
    </div>
  );
}
