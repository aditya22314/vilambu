import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ActionButton } from "@/components/action-button";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { prisma } from "@/server/db";
import { getSession } from "@/server/auth/session";
import { claimShiftAction } from "@/server/actions/worker";
import { getShiftPage } from "@/server/queries/shift";
import { formatDate, formatTime } from "@/lib/time";

/** Public shift page. Placeholder UI — the design agent owns the real screen. */
export default async function ShiftPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const session = await getSession();
  const data = await getShiftPage(prisma, code, session?.userId ?? null);
  if (!data) notFound();
  const [t, locale] = [await getTranslations(), await getLocale()];
  const { event, eligibility } = data;
  const here = `/s/${event.code}`;
  return (
    <main className="space-y-4">
      <div className="flex justify-end">
        <LocaleSwitcher />
      </div>
      <Card>
        <CardHeader>
          <CardTitle>{event.title}</CardTitle>
          <p className="text-muted-foreground text-sm">{data.caterer.name}</p>
        </CardHeader>
        <CardContent className="space-y-1 text-sm">
          <p>{formatDate(event.reportAt, locale)}</p>
          <p>
            {t("shift.report")}: {formatTime(event.reportAt, locale)} · {t("shift.ends")}:{" "}
            {formatTime(event.endAt, locale)}
          </p>
          <p>
            {t("shift.venue")}: {event.venueName}{" "}
            {event.mapsUrl && (
              <a className="underline" href={event.mapsUrl} target="_blank" rel="noreferrer">
                map
              </a>
            )}
          </p>
          {event.dressCode && (
            <p>
              {t("shift.dressCode")}: {event.dressCode}
            </p>
          )}
          {event.dropNote && (
            <p>
              {t("shift.drop")}: {event.dropNote}
            </p>
          )}
        </CardContent>
      </Card>
      {eligibility.opensForEveryoneAt && (
        <p className="text-sm">
          {t("shift.opensForEveryoneAt", {
            time: formatTime(eligibility.opensForEveryoneAt, locale),
          })}
        </p>
      )}
      {data.myClaim && (
        <Link href={`/me/claims/${data.myClaim.id}`} className="block rounded-md border p-3">
          <Badge>{t(`status.${data.myClaim.status}`)}</Badge>
        </Link>
      )}
      <div className="space-y-2">
        {data.roles.map((r) => (
          <div key={r.id} className="flex items-center justify-between rounded-md border p-3">
            <div>
              <div className="font-medium">
                {r.name} · {t("shift.pay", { amount: r.payPerHead })}
              </div>
              <div className="text-muted-foreground text-xs">
                {t("shift.filled", { filled: r.filled, total: r.headcount })}
              </div>
            </div>
            {eligibility.reason === "UNAUTHENTICATED" ? (
              <Link className="underline" href={`/login?next=${encodeURIComponent(here)}`}>
                {t("shift.loginToClaim")}
              </Link>
            ) : eligibility.reason === "NEEDS_ONBOARDING" ? (
              <Link className="underline" href={`/onboarding?next=${encodeURIComponent(here)}`}>
                {t("errors.NEEDS_ONBOARDING")}
              </Link>
            ) : eligibility.canClaim ? (
              <ActionButton action={claimShiftAction.bind(null, { roleId: r.id })}>
                {r.isFull ? t("shift.joinWaitlist") : t("shift.imIn")}
              </ActionButton>
            ) : null}
          </div>
        ))}
      </div>
      {eligibility.reason &&
        !["UNAUTHENTICATED", "NEEDS_ONBOARDING", "ALREADY_CLAIMED"].includes(
          eligibility.reason,
        ) && <p className="text-muted-foreground text-sm">{t(`errors.${eligibility.reason}`)}</p>}
      <footer className="text-muted-foreground pt-8 text-center text-xs">
        {t("common.poweredBy")}
      </footer>
    </main>
  );
}
