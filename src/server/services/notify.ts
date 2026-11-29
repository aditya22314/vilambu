import * as webpush from "web-push";
import type { PrismaClient } from "@/generated/prisma/client";
import { getServerTranslator } from "@/lib/i18n/translator";
import { isAllowedPushEndpoint } from "@/lib/validators";
import { formatDate, formatTime } from "@/lib/time";
import { logError } from "../log";

/**
 * Notifications abstraction.
 *
 * Services produce `Notice`s (what happened, to whom). `sendNotice` renders them in the
 * user's locale and hands a `PushPayload` to a `NotificationProvider`. Sends are idempotent
 * via NotificationLog.dedupeKey, so Inngest step retries never double-notify.
 */

export type NoticeKind =
  "reconfirm" | "released" | "promotedConfirm" | "promoted" | "eventCancelled" | "eventChanged";

export interface Notice {
  userId: string;
  kind: NoticeKind;
  /** Deep link opened on notification click, e.g. /me/claims/abc */
  url: string;
  claimId?: string;
  /** Raw facts; rendered per-locale by renderNotice(). */
  vars: { title: string; at?: Date; deadline?: Date };
  /** Unique key for idempotency. Defaults to `${kind}:${claimId ?? userId}`. */
  dedupeKey?: string;
}

export interface PushPayload {
  title: string;
  body: string;
  url: string;
  tag?: string;
}

export interface PushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface DeliveryResult {
  delivered: number;
  /** Endpoints that returned 404/410 and must be deleted. */
  goneEndpoints: string[];
}

export interface NotificationProvider {
  readonly name: string;
  send(
    user: { id: string; subscriptions: PushTarget[] },
    payload: PushPayload,
  ): Promise<DeliveryResult>;
}

export class ConsoleProvider implements NotificationProvider {
  readonly name = "console";
  async send(user: { id: string; subscriptions: PushTarget[] }, payload: PushPayload) {
    console.info(
      `[notify:console] user=${user.id} subs=${user.subscriptions.length} ${payload.title} — ${payload.body} (${payload.url})`,
    );
    return { delivered: user.subscriptions.length, goneEndpoints: [] };
  }
}

export class WebPushProvider implements NotificationProvider {
  readonly name = "webpush";
  constructor(opts: { publicKey: string; privateKey: string; subject: string }) {
    webpush.setVapidDetails(opts.subject, opts.publicKey, opts.privateKey);
  }
  async send(user: { id: string; subscriptions: PushTarget[] }, payload: PushPayload) {
    const goneEndpoints: string[] = [];
    let delivered = 0;
    const body = JSON.stringify(payload);
    await Promise.all(
      user.subscriptions.map(async (s) => {
        if (!isAllowedPushEndpoint(s.endpoint)) {
          goneEndpoints.push(s.endpoint); // never POST to a non-push-service host
          return;
        }
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            body,
            { TTL: 6 * 3600, urgency: "high" },
          );
          delivered++;
        } catch (e) {
          const status = (e as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) goneEndpoints.push(s.endpoint);
          else console.warn(`[notify:webpush] send failed (${status ?? "?"}) for user ${user.id}`);
        }
      }),
    );
    return { delivered, goneEndpoints };
  }
}

/** Test helper: records payloads in memory. */
export class MemoryProvider implements NotificationProvider {
  readonly name = "memory";
  sent: { userId: string; payload: PushPayload }[] = [];
  gone = new Set<string>();
  async send(user: { id: string; subscriptions: PushTarget[] }, payload: PushPayload) {
    this.sent.push({ userId: user.id, payload });
    const goneEndpoints = user.subscriptions.map((s) => s.endpoint).filter((e) => this.gone.has(e));
    return { delivered: user.subscriptions.length - goneEndpoints.length, goneEndpoints };
  }
}

let cachedProvider: NotificationProvider | null = null;

/** NOTIFY_PROVIDER=console|webpush. Defaults to webpush when VAPID keys exist, else console. */
export function getNotificationProvider(): NotificationProvider {
  if (cachedProvider) return cachedProvider;
  const pref = process.env.NOTIFY_PROVIDER;
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || "mailto:support@vilambu.app";
  if (pref !== "console" && publicKey && privateKey) {
    cachedProvider = new WebPushProvider({ publicKey, privateKey, subject });
  } else {
    cachedProvider = new ConsoleProvider();
  }
  return cachedProvider;
}

export function renderNotice(notice: Notice, locale: string): PushPayload {
  const t = getServerTranslator(locale);
  const { title, at, deadline } = notice.vars;
  const when = at ? `${formatDate(at, locale)}, ${formatTime(at, locale)}` : "";
  const time = deadline ? formatTime(deadline, locale) : "";
  const vars = { title, when, time };
  return {
    title: t(`push.${notice.kind}.title`, vars),
    body: t(`push.${notice.kind}.body`, vars),
    url: notice.url,
    tag: notice.claimId ? `claim-${notice.claimId}` : notice.kind,
  };
}

export function noticeDedupeKey(n: Notice): string {
  return n.dedupeKey ?? `${n.kind}:${n.claimId ?? n.userId}`;
}

/**
 * Render + deliver one notice. Returns false if it was already sent (dedupe) or the user is gone.
 * Never throws for delivery failures (logs instead).
 */
export async function sendNotice(
  db: PrismaClient,
  provider: NotificationProvider,
  notice: Notice,
): Promise<boolean> {
  const dedupeKey = noticeDedupeKey(notice);
  const user = await db.user.findUnique({
    where: { id: notice.userId },
    select: { id: true, locale: true, deletedAt: true, pushSubs: true },
  });
  if (!user || user.deletedAt) return false;
  const created = await db.notificationLog
    .create({
      data: { userId: user.id, dedupeKey, kind: notice.kind, claimId: notice.claimId },
    })
    .then(() => true)
    .catch((e: { code?: string }) => {
      if (e.code === "P2002") return false;
      throw e;
    });
  if (!created) return false;
  const payload = renderNotice(notice, user.locale);
  try {
    const res = await provider.send(
      {
        id: user.id,
        subscriptions: user.pushSubs.map((s) => ({
          endpoint: s.endpoint,
          p256dh: s.p256dh,
          auth: s.auth,
        })),
      },
      payload,
    );
    if (res.goneEndpoints.length) {
      await db.pushSubscription.deleteMany({ where: { endpoint: { in: res.goneEndpoints } } });
    }
    await db.notificationLog.update({ where: { dedupeKey }, data: { sentCount: res.delivered } });
  } catch (e) {
    logError("[notify] delivery error", e);
  }
  return true;
}

/** Convenience API from the spec: notify a user with an already-rendered payload. */
export async function notifyUser(
  db: PrismaClient,
  userId: string,
  payload: PushPayload,
  provider: NotificationProvider = getNotificationProvider(),
): Promise<DeliveryResult> {
  const subs = await db.pushSubscription.findMany({ where: { userId } });
  const res = await provider.send(
    {
      id: userId,
      subscriptions: subs.map((s) => ({ endpoint: s.endpoint, p256dh: s.p256dh, auth: s.auth })),
    },
    payload,
  );
  if (res.goneEndpoints.length) {
    await db.pushSubscription.deleteMany({ where: { endpoint: { in: res.goneEndpoints } } });
  }
  return res;
}

/** Devices per user. Each notice fans out to every subscription, so this bounds the fan-out. */
export const MAX_PUSH_SUBS_PER_USER = 5;

export async function savePushSubscription(
  db: PrismaClient,
  userId: string,
  sub: PushTarget & { userAgent?: string | null },
) {
  // Keep only the newest few devices for this user.
  const old = await db.pushSubscription.findMany({
    where: { userId, endpoint: { not: sub.endpoint } },
    orderBy: { createdAt: "desc" },
    skip: MAX_PUSH_SUBS_PER_USER - 1,
    select: { id: true },
  });
  if (old.length)
    await db.pushSubscription.deleteMany({ where: { id: { in: old.map((o) => o.id) } } });
  return db.pushSubscription.upsert({
    where: { endpoint: sub.endpoint },
    create: {
      userId,
      endpoint: sub.endpoint,
      p256dh: sub.p256dh,
      auth: sub.auth,
      userAgent: sub.userAgent ?? null,
    },
    update: { userId, p256dh: sub.p256dh, auth: sub.auth, userAgent: sub.userAgent ?? null },
  });
}

export async function deletePushSubscription(db: PrismaClient, userId: string, endpoint: string) {
  await db.pushSubscription.deleteMany({ where: { userId, endpoint } });
}
