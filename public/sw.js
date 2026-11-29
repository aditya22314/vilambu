/* Vilambu service worker (minimal). Payload contract from src/server/services/notify.ts:
 *   { title: string, body: string, url: string, tag?: string }
 * The integration agent may replace this with Serwist; keep the payload contract.
 *
 * Deliberately NO fetch handler / caching: pages are per-user (session cookie), so a cache here
 * could show one person's roster or shifts to whoever uses the phone next.
 */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = { title: "Vilambu", body: "", url: "/me" };
  try {
    data = { ...data, ...event.data.json() };
  } catch {
    /* ignore malformed payloads */
  }
  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      tag: data.tag,
      renotify: Boolean(data.tag),
      data: { url: data.url },
      icon: "/icon-192.png",
      badge: "/icon-192.png",
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // Only ever open our own pages from a notification.
  let target = new URL(event.notification.data?.url || "/me", self.location.origin);
  if (target.origin !== self.location.origin) target = new URL("/me", self.location.origin);
  const url = target.href;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (c.url === url && "focus" in c) return c.focus();
      }
      return self.clients.openWindow(url);
    }),
  );
});
