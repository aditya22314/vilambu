import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/page-header";
import { buttonVariants } from "@/components/ui/button";
import { prisma } from "@/server/db";
import { requireUserOrRedirect } from "@/server/auth/session";
import { getCatererDashboard, pickCatererId } from "@/server/queries/caterer";
import { EventForm } from "../../_components/event-form";
import { newEventInitial } from "../../_components/event-initial";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("eventForm");
  return { title: t("newTitle") };
}

export default async function NewEventPage({
  searchParams,
}: {
  searchParams: Promise<{ caterer?: string }>;
}) {
  const user = await requireUserOrRedirect("/c/events/new");
  const catererId = pickCatererId(user.memberships, (await searchParams).caterer);
  if (!catererId) redirect("/c/signup");
  const [t, locale] = [await getTranslations(), await getLocale()];
  const dash = await getCatererDashboard(prisma, user.id, catererId);
  const back = { href: `/c?caterer=${catererId}`, label: t("nav.events") };

  if (dash.role !== "OWNER" || !dash.plan.canCreateEvents) {
    const msg = dash.role !== "OWNER" ? t("caterer.supervisorNote") : t("caterer.planExpired");
    return (
      <div className="mx-auto max-w-3xl">
        <PageHeader back={back} title={t("eventForm.newTitle")} />
        <div className="border-bad/30 bg-bad-soft text-bad space-y-3 rounded-2xl border p-4 font-semibold">
          <p>{msg}</p>
          {dash.role === "OWNER" && (
            <Link href={`/c/settings?caterer=${catererId}#billing`} className={buttonVariants()}>
              {t("caterer.payNow")}
            </Link>
          )}
        </div>
      </div>
    );
  }

  const last = await prisma.event.findFirst({
    where: { catererId, status: { not: "CANCELLED" } },
    orderBy: { createdAt: "desc" },
    select: {
      title: true,
      reportAt: true,
      endAt: true,
      dressCode: true,
      dropNote: true,
      reconfirmLeadHours: true,
      reconfirmWindowHours: true,
      roles: {
        orderBy: { sortOrder: "asc" },
        select: { name: true, headcount: true, payPerHead: true },
      },
    },
  });

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader back={back} title={t("eventForm.newTitle")} description={dash.caterer.name} />
      <EventForm catererId={catererId} initial={newEventInitial(new Date(), locale, last)} />
    </div>
  );
}
