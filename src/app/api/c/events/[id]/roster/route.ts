import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/server/db";
import { requireUser } from "@/server/auth/session";
import { jsonError } from "@/server/http";
import { getEventRoster } from "@/server/queries/caterer";
import { LOCALE_COOKIE, toLocale } from "@/lib/i18n/config";

/** GET /api/c/events/:id/roster → live roster JSON (poll every 5 s from the roster screen). */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const user = await requireUser();
    const locale = toLocale((await cookies()).get(LOCALE_COOKIE)?.value);
    const data = await getEventRoster(prisma, user.id, id, locale);
    return NextResponse.json(
      { ok: true, roles: data.roles, event: { id: data.event.id, status: data.event.status } },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    return jsonError(e);
  }
}
