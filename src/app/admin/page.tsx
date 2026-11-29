import { notFound } from "next/navigation";
import { prisma } from "@/server/db";
import { requireUserOrRedirect } from "@/server/auth/session";
import { listCaterersForAdmin } from "@/server/queries/admin";
import { formatDate } from "@/lib/time";
import { AdminRowActions } from "./row-actions";

export default async function AdminPage() {
  const user = await requireUserOrRedirect("/admin");
  if (!user.isAdmin) notFound();
  const rows = await listCaterersForAdmin(prisma);
  return (
    <main className="space-y-4">
      <h1 className="text-xl font-semibold">Admin · Caterers</h1>
      {rows.map((c) => (
        <div key={c.id} className="space-y-1 rounded-md border p-3 text-sm">
          <div className="font-medium">
            {c.name} ({c.area}) · {c.effective.status}
          </div>
          <div>
            Trial ends {formatDate(c.trialEndsAt, "en")} · Paid until{" "}
            {c.paidUntil ? formatDate(c.paidUntil, "en") : "—"} · {c.eventsCount} events
          </div>
          <div className="text-muted-foreground">
            {c.owners.map((o) => `${o.name ?? ""} ${o.phone}`).join(", ")}
          </div>
          <AdminRowActions catererId={c.id} />
        </div>
      ))}
    </main>
  );
}
