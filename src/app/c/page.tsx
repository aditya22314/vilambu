import Link from "next/link";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { prisma } from "@/server/db";
import { requireUserOrRedirect } from "@/server/auth/session";
import { getCatererDashboard, pickCatererId } from "@/server/queries/caterer";
import { formatDate, formatTime } from "@/lib/time";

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
  return (
    <main className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">{data.caterer.name}</h1>
        <Link className="text-sm underline" href={`/c/settings?caterer=${catererId}`}>
          {t("caterer.members")} / {t("caterer.billing")}
        </Link>
      </div>
      <div className="rounded-md border p-3 text-sm">
        <Badge>{t(`status.${data.plan.status}`)}</Badge>{" "}
        {data.plan.status === "TRIAL" &&
          t("caterer.trialEnds", { date: formatDate(data.plan.trialEndsAt, locale) })}
        {data.plan.status === "EXPIRED" && t("caterer.planExpired")}
      </div>
      {data.role === "OWNER" && data.plan.canCreateEvents && (
        <Link
          className="block rounded-md bg-black p-3 text-center text-white"
          href={`/c/events/new?caterer=${catererId}`}
        >
          {t("caterer.newEvent")}
        </Link>
      )}
      <h2 className="font-medium">{t("caterer.events")}</h2>
      {[...data.upcoming, ...data.past].map((e) => (
        <Link key={e.id} href={`/c/events/${e.id}`} className="block rounded-md border p-3">
          <div className="font-medium">{e.title}</div>
          <div className="text-muted-foreground text-sm">
            {formatDate(e.reportAt, locale)} {formatTime(e.reportAt, locale)} · {e.filled}/{e.total}{" "}
            ({e.fillPct}%)
            {e.waitlisted ? ` · +${e.waitlisted}` : ""}
          </div>
          <Badge variant="secondary">{t(`status.${e.status}`)}</Badge>
        </Link>
      ))}
    </main>
  );
}
