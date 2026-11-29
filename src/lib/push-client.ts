/**
 * Web Push subscribe flow: register /sw.js, fetch the VAPID public key, subscribe, and save
 * the subscription on the server (POST /api/push/subscribe).
 */
export type EnableResult = "enabled" | "denied" | "error" | "not-wired";

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export async function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return null;
  try {
    await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    return await navigator.serviceWorker.ready;
  } catch {
    return null;
  }
}

export async function enableNotifications(): Promise<EnableResult> {
  if (!("Notification" in window) || !("PushManager" in window)) return "error";
  const keyRes = await fetch("/api/push/subscribe").catch(() => null);
  const publicKey: string | null = keyRes
    ? ((await keyRes.json().catch(() => null))?.publicKey ?? null)
    : null;
  if (!publicKey) return "not-wired";

  const permission = await Notification.requestPermission();
  if (permission !== "granted") return "denied";

  const reg = await registerServiceWorker();
  if (!reg) return "error";
  try {
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      }));
    const res = await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(sub.toJSON()),
    });
    return res.ok ? "enabled" : "error";
  } catch {
    return "error";
  }
}
