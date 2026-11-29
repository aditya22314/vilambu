/**
 * Web Push subscribe flow — PLACEHOLDER for the integration agent.
 *
 * To implement: register /sw.js, GET /api/push/subscribe → { publicKey },
 * registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey }),
 * POST the subscription JSON to /api/push/subscribe. Return "enabled" | "denied" | "error".
 */
export type EnableResult = "enabled" | "denied" | "error" | "not-wired";

export async function enableNotifications(): Promise<EnableResult> {
  return "not-wired";
}
