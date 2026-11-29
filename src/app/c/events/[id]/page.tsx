import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { ActionButton } from "@/components/action-button";
import { prisma } from "@/server/db";
import { requireUserOrRedirect } from "@/server/auth/session";
import { isAppError } from "@/server/errors";
import { cancelEventAction } from "@/server/actions/caterer";
import {
  markAttendanceAction,
  removeFromRosterAction,
  reviewCheckInAction,
} from "@/server/actions/roster";
import { getEventRoster } from "@/server/queries/caterer";
import { formatDateTime, formatTime } from "@/lib/time";
import { toLocale } from "@/lib/i18n/config";

/** Live roster (placeholder). Design agent: poll GET /api/c/events/[id]/roster every 5 s. */
export default async function RosterPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUserOrRedirect(`/c/events/${id}`);
  const locale = toLocale(await getLocale());
  const data = await getEventRoster(prisma, user.id, id, locale).catch((e) => {
    if (isAppError(e) && (e.code === "FORBIDDEN" || e.code === "NOT_FOUND")) return null;
    throw e;
  });
  if (!data) notFound();
  const t = await getTranslations();
  const { event } = data;
  return (
    <main className="space-y-4">
      <h1 className="text-xl font-semibold">{event.title}</h1>
      <p className="text-sm">
        {formatDateTime(event.reportAt, locale)} – {formatTime(event.endAt, locale)} ·{" "}
        <Badge>{t(`status.${event.status}`)}</Badge>
      </p>
      <div className="flex flex-wrap gap-3 text-sm underline">
        <Link href={`/c/events/${event.id}/edit`}>Edit</Link>
        <a href={data.exportUrl}>{t("caterer.exportCsv")}</a>
        <a href={data.share.waMl} target="_blank" rel="noreferrer">
          {t("caterer.share")} (മലയാളം)
        </a>
        <a href={data.share.waEn} target="_blank" rel="noreferrer">
          {t("caterer.share")} (English)
        </a>
        <Link href={`/s/${event.code}`}>/s/{event.code}</Link>
      </div>
      <pre className="bg-muted rounded-md p-3 text-xs whitespace-pre-wrap">
        {locale === "ml" ? data.share.ml : data.share.en}
      </pre>
      {data.roles.map((r) => (
        <section key={r.id} className="space-y-2">
          <h2 className="font-medium">
            {r.name} — {r.counts.filled}/{r.headcount} · ✓{r.counts.reconfirmed} · ⌂
            {r.counts.checkedIn} · ⚑{r.counts.flagged} · ⋯{r.counts.waitlisted}
          </h2>
          {r.claims.map((c) => (
            <div key={c.id} className="space-y-1 rounded-md border p-2 text-sm">
              <div className="flex justify-between">
                <span>
                  {c.user.name ?? "—"} · {c.user.phone.startsWith("deleted:") ? "" : c.user.phone}
                </span>
                <Badge variant={c.checkInFlagged ? "destructive" : "secondary"}>
                  {t(`status.${c.status}`)}
                </Badge>
              </div>
              <div className="flex flex-wrap gap-2">
                {c.remindUrl && (
                  <a className="underline" href={c.remindUrl} target="_blank" rel="noreferrer">
                    {t("caterer.remindOnWhatsApp")}
                  </a>
                )}
                {c.checkInFlagged && (
                  <>
                    <ActionButton
                      action={reviewCheckInAction.bind(null, { claimId: c.id, approve: true })}
                    >
                      OK
                    </ActionButton>
                    <ActionButton
                      variant="outline"
                      action={reviewCheckInAction.bind(null, { claimId: c.id, approve: false })}
                    >
                      ✕
                    </ActionButton>
                  </>
                )}
                {["CONFIRMED", "RECONFIRMED", "NO_SHOW", "CHECKED_IN"].includes(c.status) &&
                  data.canCorrect && (
                    <>
                      <ActionButton
                        variant="outline"
                        action={markAttendanceAction.bind(null, { claimId: c.id, attended: true })}
                      >
                        {t("status.CHECKED_IN")}
                      </ActionButton>
                      <ActionButton
                        variant="outline"
                        action={markAttendanceAction.bind(null, { claimId: c.id, attended: false })}
                      >
                        {t("status.NO_SHOW")}
                      </ActionButton>
                    </>
                  )}
                {["CONFIRMED", "RECONFIRMED", "WAITLISTED"].includes(c.status) && (
                  <ActionButton
                    variant="ghost"
                    action={removeFromRosterAction.bind(null, { claimId: c.id })}
                  >
                    {t("common.cancel")}
                  </ActionButton>
                )}
              </div>
            </div>
          ))}
        </section>
      ))}
      {event.status === "OPEN" && (
        <ActionButton
          variant="destructive"
          action={cancelEventAction.bind(null, { eventId: event.id })}
          confirm="Cancel event?"
        >
          {t("common.cancel")}
        </ActionButton>
      )}
    </main>
  );
}
