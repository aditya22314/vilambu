import type { Metadata } from "next";
import { cn } from "@/lib/utils";
import { redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Building2, IndianRupee, MessageCircle, QrCode, Smartphone, Users } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { StatusChip } from "@/components/status-chip";
import { Button } from "@/components/ui/button";
import { formatShortDate } from "@/lib/format";
import { toLocale } from "@/lib/i18n/config";
import { formatDate } from "@/lib/time";
import { prisma } from "@/server/db";
import { requireUserOrRedirect } from "@/server/auth/session";
import { getCatererSettings, pickCatererId } from "@/server/queries/caterer";
import { ProfileForm } from "./_components/profile-form";
import { Team } from "./_components/team";
import { LogoutButton } from "./_components/logout-button";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("settings");
  return { title: t("title") };
}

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
  const isOwner = data.role === "OWNER";
  const b = data.billing;

  return (
    <div className="space-y-6">
      <PageHeader title={t("settings.title")} description={data.caterer.name} />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
        <div className="space-y-6">
          <Card icon={Building2} title={t("settings.profile")}>
            <ProfileForm caterer={data.caterer} readOnly={!isOwner} />
          </Card>
          <Card icon={Users} title={t("settings.members")}>
            <Team
              catererId={catererId}
              catererName={data.caterer.name}
              members={data.members}
              meId={user.id}
              isOwner={isOwner}
            />
          </Card>
        </div>

        {/* On a phone, an owner whose trial is ending or over sees billing first. */}
        <div
          id="billing"
          className={cn("scroll-mt-3", b && b.plan.status !== "ACTIVE" && "max-lg:order-first")}
        >
          <Card icon={IndianRupee} title={t("settings.billing")}>
            {!b ? (
              <p className="text-muted-foreground">{t("settings.ownerOnly")}</p>
            ) : (
              <div className="space-y-5">
                <div className="bg-leaf-veins rounded-2xl p-4 text-white">
                  <div className="flex flex-wrap-reverse items-start justify-between gap-x-3 gap-y-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-white/80">
                        {t(`settings.tier${b.tier}`)}
                      </p>
                      <p className="font-display tabular text-3xl font-bold whitespace-nowrap">
                        {t("settings.perMonth", { amount: b.amount })}
                      </p>
                    </div>
                    <StatusChip status={b.plan.status} className="border-white/30" />
                  </div>
                  <p className="mt-2 text-sm text-white/85">
                    {b.plan.status === "TRIAL"
                      ? t("caterer.trialDaysLeft", { days: b.plan.daysLeft })
                      : b.plan.status === "ACTIVE" && b.plan.paidUntil
                        ? t("caterer.activeUntil", { date: formatDate(b.plan.paidUntil, locale) })
                        : t("caterer.planExpired")}
                  </p>
                </div>

                <div className="space-y-2">
                  <h3 className="font-semibold">{t("settings.payTitle")}</h3>
                  <Button asChild size="lg" className="w-full">
                    <a href={b.upiUrl}>
                      <Smartphone aria-hidden />
                      {t("caterer.payWithUpi")} · ₹{b.amount}
                    </a>
                  </Button>
                  <p className="text-muted-foreground text-sm">{t("settings.payHint")}</p>
                </div>

                <div className="bg-paper flex flex-col items-center gap-2 rounded-2xl border p-4 text-center">
                  <p className="text-muted-foreground flex items-center gap-1.5 text-sm font-semibold">
                    <QrCode className="size-4" aria-hidden />
                    {t("settings.scanQr")}
                  </p>
                  {/* QR of the same upi:// string (SVG generated server-side from our own data). */}
                  <div
                    className="w-48 max-w-full rounded-xl bg-white p-2 [&_svg]:h-auto [&_svg]:w-full"
                    dangerouslySetInnerHTML={{ __html: b.qrSvg }}
                  />
                </div>

                <div className="space-y-2">
                  <p className="text-[0.95rem]">{t("settings.afterPay")}</p>
                  <Button asChild variant="whatsapp" className="w-full">
                    <a href={b.screenshotUrl} target="_blank" rel="noreferrer">
                      <MessageCircle aria-hidden />
                      {t("caterer.sendScreenshot")}
                    </a>
                  </Button>
                </div>

                <div className="space-y-2">
                  <h3 className="font-semibold">{t("settings.payments")}</h3>
                  {b.payments.length === 0 ? (
                    <p className="text-muted-foreground text-sm">{t("settings.noPayments")}</p>
                  ) : (
                    <ul className="divide-y rounded-xl border">
                      {b.payments.map((p) => (
                        <li
                          key={p.id}
                          className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm"
                        >
                          <span>
                            <span className="block font-semibold">
                              {t("settings.paidFor", {
                                from: formatShortDate(p.periodStart, locale),
                                to: formatShortDate(p.periodEnd, locale),
                              })}
                            </span>
                            {p.reference && (
                              <span className="text-muted-foreground tabular">
                                {t("settings.reference", { reference: p.reference })}
                              </span>
                            )}
                          </span>
                          <span className="tabular font-bold">₹{p.amount}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}
          </Card>
        </div>
      </div>
      <div className="flex justify-end">
        <LogoutButton />
      </div>
    </div>
  );
}

function Card({
  icon: Icon,
  title,
  children,
}: {
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="bg-card space-y-4 rounded-2xl border p-5 shadow-[var(--shadow-card)]">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <Icon className="text-primary size-5" aria-hidden />
        {title}
      </h2>
      {children}
    </section>
  );
}
