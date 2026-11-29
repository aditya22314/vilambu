import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireUserOrRedirect } from "@/server/auth/session";
import { pickCatererId } from "@/server/queries/caterer";
import { EventForm } from "../../_components/event-form";

export default async function NewEventPage({
  searchParams,
}: {
  searchParams: Promise<{ caterer?: string }>;
}) {
  const user = await requireUserOrRedirect("/c/events/new");
  const catererId = pickCatererId(user.memberships, (await searchParams).caterer);
  if (!catererId) redirect("/c/signup");
  const t = await getTranslations("caterer");
  return (
    <main className="space-y-4">
      <h1 className="text-xl font-semibold">{t("newEvent")}</h1>
      <EventForm catererId={catererId} />
    </main>
  );
}
