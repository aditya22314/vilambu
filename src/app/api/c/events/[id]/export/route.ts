import type { NextRequest } from "next/server";
import { requireUser } from "@/server/auth/session";
import { appCtx } from "@/server/app-context";
import { jsonError } from "@/server/http";
import { exportEventCsv } from "@/server/services/export";

/** GET /api/c/events/:id/export → attendance CSV (OWNER/SUPERVISOR of the event's caterer). */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await requireUser();
    const { csv, filename } = await exportEventCsv(appCtx(), { actorId: user.id, eventId: id });
    return new Response(csv, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return jsonError(e);
  }
}
