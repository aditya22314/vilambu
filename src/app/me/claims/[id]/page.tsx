import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { ActionButton } from "@/components/action-button";
import { prisma } from "@/server/db";
import { requireUserOrRedirect } from "@/server/auth/session";
import { cancelClaimAction, reconfirmAction } from "@/server/actions/worker";
import { getClaimDetail } from "@/server/queries/me";
import { formatDateTime, formatTime } from "@/lib/time";
import { CheckInButton } from "./check-in-button";

export default async function ClaimPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUserOrRedirect(`/me/claims/${id}`);
  const detail = await getClaimDetail(prisma, user.id, id);
  if (!detail) notFound();
  const [t, locale] = [await getTranslations(), await getLocale()];
  const { claim, actions } = detail;
  return (
    <main className="space-y-4">
      <h1 className="text-xl font-semibold">{claim.event.title}</h1>
      <p className="text-sm">
        {claim.event.caterer.name} · {claim.role.name} · ₹{claim.role.payPerHead}
      </p>
      <p className="text-sm">
        {t("shift.report")}: {formatDateTime(claim.event.reportAt, locale)} · {t("shift.ends")}:{" "}
        {formatTime(claim.event.endAt, locale)}
      </p>
      <Badge>{t(`status.${claim.status}`)}</Badge>
      {detail.waitlistPosition && (
        <p>{t("shift.youAreWaitlisted", { position: detail.waitlistPosition })}</p>
      )}
      {actions.canReconfirm && claim.reconfirmDeadline && (
        <div className="space-y-2 rounded-md border p-3">
          <p>{t("me.confirmBy", { time: formatTime(claim.reconfirmDeadline, locale) })}</p>
          <ActionButton
            className="w-full"
            action={reconfirmAction.bind(null, { claimId: claim.id, coming: true })}
          >
            {t("me.reconfirmYes")}
          </ActionButton>
          <ActionButton
            className="w-full"
            variant="outline"
            action={reconfirmAction.bind(null, { claimId: claim.id, coming: false })}
          >
            {t("me.reconfirmNo")}
          </ActionButton>
        </div>
      )}
      {actions.canCheckIn && <CheckInButton claimId={claim.id} label={t("me.arrived")} />}
      {actions.canCancel && (
        <ActionButton
          variant="ghost"
          action={cancelClaimAction.bind(null, { claimId: claim.id })}
          confirm={t("me.cancelShift") + "?"}
        >
          {t("me.cancelShift")}
        </ActionButton>
      )}
    </main>
  );
}
