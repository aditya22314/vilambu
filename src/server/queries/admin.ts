import type { PrismaClient } from "@/generated/prisma/client";
import { planState } from "../services/billing";

/** /admin caterers table. Caller must check isAdmin. */
export async function listCaterersForAdmin(db: PrismaClient, now = new Date()) {
  const caterers = await db.caterer.findMany({
    include: {
      _count: { select: { events: true } },
      members: {
        where: { role: "OWNER" },
        include: { user: { select: { name: true, phone: true } } },
      },
      payments: { orderBy: { recordedAt: "desc" }, take: 1 },
    },
    orderBy: { createdAt: "desc" },
  });
  return caterers.map((c) => ({
    id: c.id,
    name: c.name,
    area: c.area,
    planStatus: c.planStatus,
    effective: planState(c, now),
    planTier: c.planTier,
    trialEndsAt: c.trialEndsAt,
    paidUntil: c.paidUntil,
    eventsCount: c._count.events,
    owners: c.members.map((m) => m.user),
    lastPayment: c.payments[0] ?? null,
  }));
}
