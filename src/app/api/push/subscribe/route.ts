import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { prisma } from "@/server/db";
import { requireUser } from "@/server/auth/session";
import { AppError } from "@/server/errors";
import { forbiddenOrigin, isSameOrigin, jsonError } from "@/server/http";
import { deletePushSubscription, savePushSubscription } from "@/server/services/notify";
import { pushSubscriptionSchema } from "@/lib/validators";
import { RATE_RULES, enforceRateLimit } from "@/server/services/rate-limit";

/** GET → { publicKey } (VAPID public key for PushManager.subscribe). */
export async function GET() {
  return NextResponse.json({ publicKey: process.env.VAPID_PUBLIC_KEY ?? null });
}

/** POST PushSubscription.toJSON() → saves it for the current user. */
export async function POST(req: NextRequest) {
  if (!isSameOrigin(req)) return forbiddenOrigin();
  try {
    const user = await requireUser();
    await enforceRateLimit(prisma, RATE_RULES.pushSubscribe, user.id);
    const parsed = pushSubscriptionSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new AppError("VALIDATION");
    await savePushSubscription(prisma, user.id, {
      endpoint: parsed.data.endpoint,
      p256dh: parsed.data.keys.p256dh,
      auth: parsed.data.keys.auth,
      userAgent: req.headers.get("user-agent")?.slice(0, 300) ?? null,
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return jsonError(e);
  }
}

/** DELETE { endpoint } → removes that subscription (only if it belongs to the user). */
export async function DELETE(req: NextRequest) {
  if (!isSameOrigin(req)) return forbiddenOrigin();
  try {
    const user = await requireUser();
    const parsed = z
      .object({ endpoint: z.string().url() })
      .safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new AppError("VALIDATION");
    await deletePushSubscription(prisma, user.id, parsed.data.endpoint);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return jsonError(e);
  }
}
