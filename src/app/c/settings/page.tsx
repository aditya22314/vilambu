import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ActionButton } from "@/components/action-button";
import { prisma } from "@/server/db";
import { requireUserOrRedirect } from "@/server/auth/session";
import { removeMemberAction } from "@/server/actions/caterer";
import { getCatererSettings, pickCatererId } from "@/server/queries/caterer";
import { formatDate } from "@/lib/time";
import { toLocale } from "@/lib/i18n/config";
import { AddMemberForm } from "./add-member-form";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ caterer?: string }>;
}) {
  const user = await requireUserOrRedirect("/c/settings");
  const catererId = pickCatererId(user.memberships, (await searchParams).caterer);
  if (!catererId) redirect("/c/signup");
  const locale = toLocale(await getLocale());
  const data = await getCatererSettings(prisma, user.id, catererId, locale);
  const t = await getTranslations();
  return (
    <main className="space-y-6">
      <h1 className="text-xl font-semibold">{data.caterer.name}</h1>
      <section className="space-y-2">
        <h2 className="font-medium">{t("caterer.members")}</h2>
        {data.members.map((m) => (
          <div
            key={m.id}
            className="flex items-center justify-between rounded-md border p-2 text-sm"
          >
            <span>
              {m.user.name ?? m.user.phone} · {m.role}
            </span>
            {data.role === "OWNER" && m.user.id !== user.id && (
              <ActionButton
                variant="ghost"
                action={removeMemberAction.bind(null, { catererId, memberId: m.id })}
              >
                ✕
              </ActionButton>
            )}
          </div>
        ))}
        {data.role === "OWNER" && <AddMemberForm catererId={catererId} />}
      </section>
      {data.billing && (
        <section className="space-y-2">
          <h2 className="font-medium">{t("caterer.billing")}</h2>
          <p className="text-sm">
            {t(`status.${data.billing.plan.status}`)} · {data.billing.tier} · ₹{data.billing.amount}
            /month
            {data.billing.plan.paidUntil && ` · ${formatDate(data.billing.plan.paidUntil, locale)}`}
          </p>
          <a
            className="block rounded-md bg-black p-3 text-center text-white"
            href={data.billing.upiUrl}
          >
            {t("caterer.payWithUpi")}
          </a>
          {/* QR of the same upi:// string (SVG generated server-side by the qrcode lib) */}
          <div className="mx-auto w-48" dangerouslySetInnerHTML={{ __html: data.billing.qrSvg }} />
          <a
            className="block text-center underline"
            href={data.billing.screenshotUrl}
            target="_blank"
            rel="noreferrer"
          >
            {t("caterer.sendScreenshot")}
          </a>
        </section>
      )}
    </main>
  );
}
