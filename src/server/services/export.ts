import { formatIsoLocal } from "@/lib/time";
import type { Ctx } from "../context";
import { RULES } from "../config";
import { assertEventAccess } from "./shared";

export interface AttendanceRow {
  name: string | null;
  phone: string;
  role: string;
  status: string;
  checkedInAt: Date | null;
  flagged: boolean;
  pay: number;
}

export const CSV_HEADERS = [
  "Name",
  "Phone",
  "Role",
  "Status",
  "Check-in time (IST)",
  "Flagged",
  "Pay (INR)",
];

/** RFC 4180 quoting + spreadsheet formula-injection guard. */
export function csvCell(v: string | number | null | undefined): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\r\n]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}

/** CSV string with UTF-8 BOM (so Excel shows Malayalam names correctly). */
export function buildAttendanceCsv(rows: AttendanceRow[]): string {
  const lines = [CSV_HEADERS.map(csvCell).join(",")];
  for (const r of rows) {
    lines.push(
      [
        r.name ?? "",
        r.phone.startsWith("deleted:") ? "" : r.phone,
        r.role,
        r.status,
        r.checkedInAt ? formatIsoLocal(r.checkedInAt) : "",
        r.flagged ? "yes" : "",
        r.pay,
      ]
        .map(csvCell)
        .join(","),
    );
  }
  return "﻿" + lines.join("\r\n") + "\r\n";
}

/** Loads the roster (auth-checked) and builds the CSV + a filename. */
export async function exportEventCsv(ctx: Ctx, input: { actorId: string; eventId: string }) {
  const event = await assertEventAccess(ctx.db, input.actorId, input.eventId, RULES.ROSTER_ROLES);
  const claims = await ctx.db.claim.findMany({
    where: { eventId: event.id },
    include: { user: true, role: true },
    orderBy: [{ role: { sortOrder: "asc" } }, { createdAt: "asc" }],
  });
  const csv = buildAttendanceCsv(
    claims.map((c) => ({
      name: c.user.name,
      phone: c.user.phone,
      role: c.role.name,
      status: c.status,
      checkedInAt: c.checkedInAt,
      flagged: c.checkInFlagged,
      pay: c.role.payPerHead,
    })),
  );
  const date = formatIsoLocal(event.reportAt).slice(0, 10);
  return { csv, filename: `vilambu-${event.code}-${date}.csv` };
}
