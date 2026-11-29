import type { Event, Role } from "@/generated/prisma/client";
import type { Ctx } from "../context";
import { AppError } from "../errors";
import { RULES } from "../config";
import { eventInputSchema, type EventInput } from "@/lib/validators/event";
import type { AppEvent } from "../inngest/events";
import { assertCanCreateEvent } from "./billing";
import { promoteWaitlistTx, promotionEvents, promotionNotices, type Promotion } from "./claims";
import { generateShortCode } from "./shortcode";
import {
  ACTIVE_STATUSES,
  HOLDING_STATUSES,
  TX_OPTIONS,
  assertEventAccess,
  assertMember,
  claimUrl,
  countActive,
  isUniqueViolation,
  lockRole,
  reconfirmAtOf,
} from "./shared";

export type EventWithRoles = Event & { roles: Role[] };

/** Inngest lifecycle schedule for an event (Spec 7.3 / 7.6). */
export function lifecycleSchedule(
  e: Pick<Event, "reportAt" | "endAt" | "reconfirmLeadHours" | "reconfirmWindowHours">,
) {
  const reconfirmAt = reconfirmAtOf(e);
  return {
    reconfirmAt,
    deadline: new Date(reconfirmAt.getTime() + e.reconfirmWindowHours * 3600_000),
    completeAt: new Date(e.endAt.getTime() + RULES.COMPLETE_AFTER_END_HOURS * 3600_000),
  };
}

function parseInput(raw: unknown): EventInput {
  const parsed = eventInputSchema.safeParse(raw);
  if (!parsed.success) {
    throw new AppError("VALIDATION", "invalid event", { issues: parsed.error.issues });
  }
  return parsed.data;
}

/* -------------------------------------------------------------------------- */

export async function createEvent(
  ctx: Ctx,
  input: { actorId: string; catererId: string; data: unknown },
): Promise<EventWithRoles> {
  const now = ctx.now();
  await assertMember(ctx.db, input.actorId, input.catererId, RULES.EVENT_EDITOR_ROLES);
  await assertCanCreateEvent(ctx.db, input.catererId, now);
  const d = parseInput(input.data);
  if (d.reportAt <= now)
    throw new AppError("VALIDATION", "reportAt in past", { field: "reportAt" });

  let event: EventWithRoles | null = null;
  for (let attempt = 0; attempt < 5 && !event; attempt++) {
    try {
      event = await ctx.db.event.create({
        data: {
          code: generateShortCode(),
          catererId: input.catererId,
          createdById: input.actorId,
          title: d.title,
          venueName: d.venueName,
          venueAddress: d.venueAddress,
          mapsUrl: d.mapsUrl,
          venueLat: d.venueLat,
          venueLng: d.venueLng,
          reportAt: d.reportAt,
          endAt: d.endAt,
          dressCode: d.dressCode,
          dropNote: d.dropNote,
          notes: d.notes,
          opensAt: d.opensAt ?? now,
          priorityMinScore: d.priorityMinScore ?? null,
          priorityWindowMins: d.priorityWindowMins ?? null,
          reconfirmLeadHours: d.reconfirmLeadHours,
          reconfirmWindowHours: d.reconfirmWindowHours,
          roles: {
            create: d.roles.map((r, i) => ({
              name: r.name,
              headcount: r.headcount,
              payPerHead: r.payPerHead,
              sortOrder: i,
            })),
          },
        },
        include: { roles: { orderBy: { sortOrder: "asc" } } },
      });
    } catch (e) {
      if (!isUniqueViolation(e)) throw e; // code collision → retry
    }
  }
  if (!event) throw new AppError("INTERNAL", "could not allocate code");
  await ctx.emit([
    { name: "event/created", data: { eventId: event.id, version: event.scheduleVersion } },
  ]);
  return event;
}

/* -------------------------------------------------------------------------- */

/**
 * Edit an event. Timing changes bump scheduleVersion (old Inngest runs are cancelled and a new
 * lifecycle is scheduled). Roles are matched by id: new ones created, missing ones deleted
 * (only if they never had claims). Headcount increase promotes the waitlist; decrease below the
 * current confirmed count is rejected.
 */
export async function updateEvent(
  ctx: Ctx,
  input: { actorId: string; eventId: string; data: unknown },
): Promise<EventWithRoles> {
  const now = ctx.now();
  const current = await assertEventAccess(
    ctx.db,
    input.actorId,
    input.eventId,
    RULES.EVENT_EDITOR_ROLES,
  );
  if (current.status === "CANCELLED" || current.status === "COMPLETED")
    throw new AppError("EVENT_LOCKED");
  if (now >= current.endAt) throw new AppError("EVENT_FINISHED");
  const d = parseInput(input.data);

  const timingChanged =
    d.reportAt.getTime() !== current.reportAt.getTime() ||
    d.endAt.getTime() !== current.endAt.getTime() ||
    d.reconfirmLeadHours !== current.reconfirmLeadHours ||
    d.reconfirmWindowHours !== current.reconfirmWindowHours;
  if (timingChanged && d.reportAt <= now) {
    throw new AppError("VALIDATION", "reportAt in past", { field: "reportAt" });
  }

  const reaskReconfirm = timingChanged && reconfirmAtOf(d) > now;
  const promotions: Promotion[] = [];
  const freedRoles: string[] = [];
  const updated = await ctx.db.$transaction(async (tx) => {
    const roles = await tx.role.findMany({ where: { eventId: current.id } });
    // Lock all roles of the event in a stable order to avoid deadlocks with claims.
    for (const r of [...roles].sort((a, b) => a.id.localeCompare(b.id))) await lockRole(tx, r.id);

    const keepIds = new Set(d.roles.filter((r) => r.id).map((r) => r.id!));
    for (const r of roles) {
      if (!keepIds.has(r.id)) {
        const n = await tx.claim.count({ where: { roleId: r.id } });
        if (n > 0) throw new AppError("ROLE_HAS_CLAIMS", undefined, { roleId: r.id });
        await tx.role.delete({ where: { id: r.id } });
      }
    }
    const grown: string[] = [];
    for (const [i, r] of d.roles.entries()) {
      if (r.id) {
        const existing = roles.find((x) => x.id === r.id);
        if (!existing) throw new AppError("NOT_FOUND", "role", { roleId: r.id });
        const active = await countActive(tx, r.id);
        if (r.headcount < active) {
          throw new AppError("HEADCOUNT_BELOW_CONFIRMED", undefined, { roleId: r.id, active });
        }
        if (r.headcount > existing.headcount) grown.push(r.id);
        await tx.role.update({
          where: { id: r.id },
          data: { name: r.name, headcount: r.headcount, payPerHead: r.payPerHead, sortOrder: i },
        });
      } else {
        await tx.role.create({
          data: {
            eventId: current.id,
            name: r.name,
            headcount: r.headcount,
            payPerHead: r.payPerHead,
            sortOrder: i,
          },
        });
      }
    }

    const ev = await tx.event.update({
      where: { id: current.id },
      data: {
        title: d.title,
        venueName: d.venueName,
        venueAddress: d.venueAddress,
        mapsUrl: d.mapsUrl,
        venueLat: d.venueLat,
        venueLng: d.venueLng,
        reportAt: d.reportAt,
        endAt: d.endAt,
        dressCode: d.dressCode,
        dropNote: d.dropNote,
        notes: d.notes,
        opensAt: d.opensAt ?? current.opensAt,
        priorityMinScore: d.priorityMinScore ?? null,
        priorityWindowMins: d.priorityWindowMins ?? null,
        reconfirmLeadHours: d.reconfirmLeadHours,
        reconfirmWindowHours: d.reconfirmWindowHours,
        ...(timingChanged ? { scheduleVersion: { increment: 1 } } : {}),
        ...(reaskReconfirm ? { reconfirmSentAt: null } : {}),
      },
      include: { roles: { orderBy: { sortOrder: "asc" } } },
    });

    if (reaskReconfirm) {
      // The reconfirmation round moved into the future: ask again later.
      await tx.claim.updateMany({
        where: { eventId: ev.id, status: "CONFIRMED", reconfirmDeadline: { not: null } },
        data: { reconfirmDeadline: null },
      });
    }
    for (const roleId of grown) {
      promotions.push(...(await promoteWaitlistTx(tx, roleId, now)));
      freedRoles.push(roleId);
    }
    return ev;
  }, TX_OPTIONS);

  const events: AppEvent[] = [];
  if (timingChanged) {
    events.push({
      name: "event/updated",
      data: { eventId: updated.id, version: updated.scheduleVersion },
    });
    const affected = await ctx.db.claim.findMany({
      where: { eventId: updated.id, status: { in: HOLDING_STATUSES } },
      select: { id: true, userId: true },
    });
    await ctx.notify(
      affected.map((c) => ({
        userId: c.userId,
        kind: "eventChanged" as const,
        claimId: c.id,
        url: claimUrl(c.id),
        vars: { title: updated.title, at: updated.reportAt },
        dedupeKey: `changed:${c.id}:v${updated.scheduleVersion}`,
      })),
    );
  }
  if (promotions.length) {
    await ctx.notify(promotionNotices(updated, promotions));
    events.push(...promotionEvents(promotions));
  }
  for (const roleId of freedRoles) {
    events.push({ name: "role/spot-freed", data: { roleId, eventId: updated.id } });
  }
  await ctx.emit(events);
  return updated;
}

/* -------------------------------------------------------------------------- */

/** Cancel an event: all held claims → CANCELLED (no late drop), workers notified, jobs cancelled. */
export async function cancelEvent(ctx: Ctx, input: { actorId: string; eventId: string }) {
  const now = ctx.now();
  const event = await assertEventAccess(
    ctx.db,
    input.actorId,
    input.eventId,
    RULES.EVENT_EDITOR_ROLES,
  );
  if (event.status === "CANCELLED") return { cancelled: 0 };
  if (event.status === "COMPLETED") throw new AppError("EVENT_LOCKED");
  // Lock every role first (same order as updateEvent) so a claim committing concurrently
  // can't land on the event after we've cancelled its claims.
  const affected = await ctx.db.$transaction(async (tx) => {
    const roles = await tx.role.findMany({ where: { eventId: event.id }, select: { id: true } });
    for (const r of roles.sort((a, b) => a.id.localeCompare(b.id))) await lockRole(tx, r.id);
    const held = await tx.claim.findMany({
      where: { eventId: event.id, status: { in: [...HOLDING_STATUSES, "CHECKED_IN"] } },
      select: { id: true, userId: true },
    });
    await tx.event.update({
      where: { id: event.id },
      data: { status: "CANCELLED", cancelledAt: now },
    });
    await tx.claim.updateMany({
      where: { id: { in: held.map((a) => a.id) } },
      data: { status: "CANCELLED", cancelledAt: now, reconfirmDeadline: null },
    });
    return held;
  }, TX_OPTIONS);
  await ctx.notify(
    affected.map((c) => ({
      userId: c.userId,
      kind: "eventCancelled" as const,
      claimId: c.id,
      url: claimUrl(c.id),
      vars: { title: event.title, at: event.reportAt },
      dedupeKey: `event-cancelled:${c.id}`,
    })),
  );
  await ctx.emit([{ name: "event/cancelled", data: { eventId: event.id } }]);
  return { cancelled: affected.length };
}

/** Stop / resume taking new claims (promotions continue while CLOSED). */
export async function setEventClaimsOpen(
  ctx: Ctx,
  input: { actorId: string; eventId: string; open: boolean },
) {
  const event = await assertEventAccess(ctx.db, input.actorId, input.eventId, RULES.ROSTER_ROLES);
  if (event.status !== "OPEN" && event.status !== "CLOSED") throw new AppError("EVENT_LOCKED");
  return ctx.db.event.update({
    where: { id: event.id },
    data: { status: input.open ? "OPEN" : "CLOSED" },
  });
}

/** Fill counts per role, used by shift page, dashboard and share message. */
export async function roleFillCounts(db: Ctx["db"], eventId: string) {
  const grouped = await db.claim.groupBy({
    by: ["roleId", "status"],
    where: { eventId },
    _count: { _all: true },
  });
  const out = new Map<
    string,
    { filled: number; waitlisted: number; checkedIn: number; reconfirmed: number }
  >();
  for (const g of grouped) {
    const cur = out.get(g.roleId) ?? { filled: 0, waitlisted: 0, checkedIn: 0, reconfirmed: 0 };
    if (ACTIVE_STATUSES.includes(g.status)) cur.filled += g._count._all;
    if (g.status === "WAITLISTED") cur.waitlisted += g._count._all;
    if (g.status === "CHECKED_IN") cur.checkedIn += g._count._all;
    if (g.status === "RECONFIRMED") cur.reconfirmed += g._count._all;
    out.set(g.roleId, cur);
  }
  return out;
}
