import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { prisma } from "@/server/db";
import { AppError } from "@/server/errors";
import { revokeSessionAndClear, setSessionCookie } from "@/server/auth/session";
import { verifierFor } from "@/server/auth/verifiers";
import { forbiddenOrigin, isSameOrigin, jsonError } from "@/server/http";
import { isAdminPhone, upsertUserOnLogin } from "@/server/services/users";
import { RATE_RULES, clientIp, enforceRateLimit } from "@/server/services/rate-limit";
import { LOCALE_COOKIE } from "@/lib/i18n/config";

/**
 * POST /api/auth/session
 *   Firebase: { idToken }            (production)
 *   Dev:      { phone, otp: "000000" } (AUTH_DEV_BYPASS=true and NODE_ENV !== "production")
 * → 200 { ok, user: { id, name, phone }, needsOnboarding, isCatererMember, isAdmin } + session cookie
 */
export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return forbiddenOrigin();
  try {
    const body = await req.json().catch(() => {
      throw new AppError("VALIDATION");
    });
    // Throttle token/OTP guessing per IP before doing any verification work.
    await enforceRateLimit(prisma, RATE_RULES.sessionIp, clientIp(req.headers));
    const { phone } = await verifierFor(body).verify(body);
    await enforceRateLimit(prisma, RATE_RULES.sessionPhone, phone);
    const locale = (await cookies()).get(LOCALE_COOKIE)?.value;
    const user = await upsertUserOnLogin(prisma, phone, locale);
    await setSessionCookie(user.id, user.sessionVersion);
    const memberships = await prisma.member.count({ where: { userId: user.id } });
    return NextResponse.json({
      ok: true,
      user: { id: user.id, name: user.name, phone: user.phone },
      needsOnboarding: !user.worker,
      isCatererMember: memberships > 0,
      isAdmin: isAdminPhone(user.phone),
    });
  } catch (e) {
    return jsonError(e);
  }
}

/** DELETE /api/auth/session → logout */
export async function DELETE(req: NextRequest) {
  if (!isSameOrigin(req)) return forbiddenOrigin();
  await revokeSessionAndClear();
  return NextResponse.json({ ok: true });
}
