import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Badge } from "@/components/ui/badge";
import { ActionButton } from "@/components/action-button";
import { LocaleSwitcher } from "@/components/locale-switcher";
import { prisma } from "@/server/db";
import { requireWorkerOrRedirect } from "@/server/auth/session";
import { deleteAccountAction } from "@/server/actions/worker";
import { logoutAction } from "@/server/actions/auth";
import { getMyShifts } from "@/server/queries/me";
import { formatDate, formatTime } from "@/lib/time";

export default async function MePage() {
  const user = await requireWorkerOrRedirect("/me");
  const [t, locale] = [await getTranslations(), await getLocale()];
  const data = await getMyShifts(prisma, user.id);
  return (
    <main className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">{t("me.title")}</h1>
        <LocaleSwitcher />
      </div>
      <p>
        {user.name} · {t("me.score")}:{" "}
        <Badge variant="secondary">
          {data.profile?.score == null
            ? t("common.new")
            : `${Math.round(data.profile.score * 100)}%`}
        </Badge>
      </p>
      {user.memberships.length > 0 && (
        <Link className="underline" href="/c">
          → {t("caterer.events")}
        </Link>
      )}
      {(["upcoming", "past"] as const).map((k) => (
        <section key={k} className="space-y-2">
          <h2 className="font-medium">{t(`me.${k}`)}</h2>
          {data[k].map((c) => (
            <Link key={c.id} href={`/me/claims/${c.id}`} className="block rounded-md border p-3">
              <div className="font-medium">{c.event.title}</div>
              <div className="text-muted-foreground text-sm">
                {formatDate(c.event.reportAt, locale)} {formatTime(c.event.reportAt, locale)} ·{" "}
                {c.role.name}
              </div>
              <Badge>{t(`status.${c.status}`)}</Badge>
            </Link>
          ))}
        </section>
      ))}
      <div className="flex flex-col gap-2 pt-6">
        <ActionButton variant="outline" action={logoutAction}>
          {t("common.logout")}
        </ActionButton>
        <ActionButton
          variant="destructive"
          action={deleteAccountAction}
          confirm={t("me.deleteConfirm")}
        >
          {t("me.deleteAccount")}
        </ActionButton>
      </div>
    </main>
  );
}
