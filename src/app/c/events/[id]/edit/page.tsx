import { notFound } from "next/navigation";
import { prisma } from "@/server/db";
import { requireUserOrRedirect } from "@/server/auth/session";
import { assertEventAccess } from "@/server/services/shared";
import { RULES } from "@/server/config";
import { toIstLocalInput } from "@/lib/time";
import { EventForm } from "../../../_components/event-form";

export default async function EditEventPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await requireUserOrRedirect(`/c/events/${id}/edit`);
  const event = await assertEventAccess(prisma, user.id, id, RULES.EVENT_EDITOR_ROLES).catch(
    () => null,
  );
  if (!event) notFound();
  const roles = await prisma.role.findMany({
    where: { eventId: id },
    orderBy: { sortOrder: "asc" },
  });
  return (
    <main className="space-y-4">
      <h1 className="text-xl font-semibold">{event.title}</h1>
      <EventForm
        catererId={event.catererId}
        eventId={event.id}
        passthrough={{
          venueAddress: event.venueAddress,
          mapsUrl: event.mapsUrl,
          notes: event.notes,
          opensAt: event.opensAt.toISOString(),
          priorityMinScore: event.priorityMinScore,
          priorityWindowMins: event.priorityWindowMins,
          reconfirmLeadHours: event.reconfirmLeadHours,
          reconfirmWindowHours: event.reconfirmWindowHours,
        }}
        initial={{
          title: event.title,
          venueName: event.venueName,
          venueLat: event.venueLat,
          venueLng: event.venueLng,
          reportAtLocal: toIstLocalInput(event.reportAt),
          endAtLocal: toIstLocalInput(event.endAt),
          dressCode: event.dressCode,
          dropNote: event.dropNote,
          roles: roles.map((r) => ({
            id: r.id,
            name: r.name,
            headcount: r.headcount,
            payPerHead: r.payPerHead,
          })),
        }}
      />
    </main>
  );
}
