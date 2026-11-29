import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { Building2 } from "lucide-react";
import { EmptyState } from "@/components/empty-state";
import { PageHeader } from "@/components/page-header";
import { StatusChip } from "@/components/status-chip";
import { displayPhone } from "@/lib/format";
import { formatDate } from "@/lib/time";
import { cn } from "@/lib/utils";
import { prisma } from "@/server/db";
import { requireUserOrRedirect } from "@/server/auth/session";
import { config } from "@/server/config";
import { listCaterersForAdmin } from "@/server/queries/admin";
import { AdminRowActions } from "./row-actions";

export const metadata: Metadata = { title: "Admin" };

export default async function AdminPage() {
  const user = await requireUserOrRedirect("/admin");
  if (!user.isAdmin) notFound();
  const [t, locale] = [await getTranslations("admin"), await getLocale()];
  const rows = await listCaterersForAdmin(prisma);
  const prices = { FOUNDING: config.prices.FOUNDING, PRO: config.prices.PRO };
  const d = (x: Date | null) => (x ? formatDate(x, locale) : t("none"));
  // eslint-disable-next-line react-hooks/purity -- request-time render
  const now = Date.now();

  return (
    <div className="space-y-5">
      <PageHeader title={t("title")} description={t("subtitle", { count: rows.length })} />
      {rows.length === 0 ? (
        <EmptyState icon={Building2} title={t("empty")} />
      ) : (
        <>
          {/* Desktop table */}
          {/* Table only where all seven columns fit (≥ 1280 px); tablets get the cards, two per row. */}
          <div className="bg-card hidden overflow-x-auto rounded-2xl border shadow-[var(--shadow-card)] xl:block">
            <table className="w-full text-left text-sm">
              <thead className="bg-muted/60 text-muted-foreground text-xs font-bold">
                <tr>
                  {[
                    "caterer",
                    "owner",
                    "plan",
                    "trialEnds",
                    "paidUntil",
                    "events",
                    "lastPayment",
                    "actions",
                  ].map((k) => (
                    <th key={k} scope="col" className="px-4 py-3 whitespace-nowrap">
                      {t(k as "caterer")}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {rows.map((c) => (
                  <tr key={c.id} className="align-middle">
                    <td className="px-4 py-3">
                      <p className="font-semibold">{c.name}</p>
                      <p className="text-muted-foreground">{c.area}</p>
                    </td>
                    <td className="px-4 py-3">
                      {c.owners.map((o) => (
                        <p key={o.phone} className="whitespace-nowrap">
                          {o.name ?? ""}{" "}
                          <span className="text-muted-foreground tabular">
                            {displayPhone(o.phone)}
                          </span>
                        </p>
                      ))}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-col gap-1">
                        <StatusChip status={c.effective.status} size="sm" />
                        <span className="text-muted-foreground text-xs font-semibold">
                          {c.planTier}
                        </span>
                      </div>
                    </td>
                    <td
                      className={cn(
                        "tabular px-4 py-3 whitespace-nowrap",
                        c.trialEndsAt.getTime() < now && "text-muted-foreground",
                      )}
                    >
                      {d(c.trialEndsAt)}
                    </td>
                    <td className="tabular px-4 py-3 whitespace-nowrap">{d(c.paidUntil)}</td>
                    <td className="tabular px-4 py-3">{c.eventsCount}</td>
                    <td className="tabular px-4 py-3 whitespace-nowrap">
                      {c.lastPayment
                        ? `₹${c.lastPayment.amount} · ${d(c.lastPayment.recordedAt)}`
                        : t("none")}
                    </td>
                    <td className="px-4 py-3">
                      <AdminRowActions
                        catererId={c.id}
                        name={c.name}
                        tier={c.planTier}
                        paidUntil={c.paidUntil?.toISOString() ?? null}
                        prices={prices}
                        ownerPhone={c.owners[0]?.phone ?? null}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Phone and tablet cards */}
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:hidden">
            {rows.map((c) => (
              <li
                key={c.id}
                className="bg-card space-y-3 rounded-2xl border p-4 shadow-[var(--shadow-card)]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold break-words">{c.name}</p>
                    <p className="text-muted-foreground text-sm">
                      {c.area} · {c.owners.map((o) => displayPhone(o.phone)).join(", ")}
                    </p>
                  </div>
                  <StatusChip status={c.effective.status} size="sm" />
                </div>
                <dl className="grid grid-cols-3 gap-2 text-sm">
                  <div>
                    <dt className="text-muted-foreground text-xs font-semibold">
                      {t("trialEnds")}
                    </dt>
                    <dd className="tabular">{d(c.trialEndsAt)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground text-xs font-semibold">
                      {t("paidUntil")}
                    </dt>
                    <dd className="tabular">{d(c.paidUntil)}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground text-xs font-semibold">{t("events")}</dt>
                    <dd className="tabular">{c.eventsCount}</dd>
                  </div>
                </dl>
                <AdminRowActions
                  catererId={c.id}
                  name={c.name}
                  tier={c.planTier}
                  paidUntil={c.paidUntil?.toISOString() ?? null}
                  prices={prices}
                  ownerPhone={c.owners[0]?.phone ?? null}
                />
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
