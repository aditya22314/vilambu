import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Ban } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { prisma } from "@/server/db";
import { requireUserOrRedirect } from "@/server/auth/session";
import { assertEventAccess } from "@/server/services/shared";
import { RULES } from "@/server/config";
import { EventForm } from "../../../_components/event-form";
import { editEventInitial } from "../../../_components/event-initial";
import { CancelEventButton } from "../../../_components/cancel-event-button";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("eventForm");
  return { title: t("editTitle") };
}

export default async function EditEventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUserOrRedirect(`/c/events/${id}/edit`);
  const event = await assertEventAccess(prisma, user.id, id, RULES.EVENT_EDITOR_ROLES).catch(
    () => null,
  );
  const t = await getTranslations();
  if (!event) {
    // A supervisor who opens an edit link gets a reason, not a 404.
    const asSupervisor = await assertEventAccess(prisma, user.id, id, RULES.ROSTER_ROLES).catch(
      () => null,
    );
    if (!asSupervisor) notFound();
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader
          back={{ href: `/c/events/${id}`, label: asSupervisor.title }}
          title={t("eventForm.editTitle")}
        />
        <p className="bg-wait-soft border-wait/30 text-wait rounded-2xl border p-4 font-semibold">
          {t("caterer.supervisorNote")}
        </p>
      </div>
    );
  }
  const roles = await prisma.role.findMany({
    where: { eventId: id },
    orderBy: { sortOrder: "asc" },
    select: { id: true, name: true, headcount: true, payPerHead: true },
  });
  const now = new Date();
  const locked = event.status === "CANCELLED" || event.status === "COMPLETED" || now >= event.endAt;
  const back = { href: `/c/events/${event.id}`, label: event.title };

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader back={back} title={t("eventForm.editTitle")} description={event.title} />
      {locked ? (
        <p className="border-bad/30 bg-bad-soft text-bad flex items-center gap-2 rounded-2xl border p-4 font-semibold">
          <Ban className="size-5" aria-hidden />
          {t("errors.EVENT_LOCKED")}
        </p>
      ) : (
        <>
          <EventForm
            catererId={event.catererId}
            eventId={event.id}
            initial={editEventInitial(event, roles, now)}
          />
          <section className="border-bad/30 mt-10 space-y-3 rounded-2xl border border-dashed p-5">
            <h2 className="text-bad text-lg font-semibold">{t("eventForm.dangerZone")}</h2>
            <p className="text-muted-foreground text-[0.95rem]">{t("eventForm.dangerBody")}</p>
            <CancelEventButton eventId={event.id} title={event.title} />
          </section>
        </>
      )}
    </div>
  );
}
