import type { ActionResult } from "@/server/actions/result";

/**
 * Calls a server action from the browser without ever throwing. A dropped connection (common on
 * budget phones at venues) rejects the action's fetch; unhandled, that replaces the whole page
 * with the error boundary. Here it becomes `{ ok: false, error: "NETWORK" }` so the caller can
 * show "No internet — tap again" and keep the user's place.
 */
export async function callAction<T>(fn: () => Promise<ActionResult<T>>): Promise<ActionResult<T>> {
  try {
    return await fn();
  } catch (e) {
    if (isRedirectLike(e)) throw e;
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    return { ok: false, error: offline || isNetworkError(e) ? "NETWORK" : "INTERNAL" };
  }
}

function isNetworkError(e: unknown) {
  return (
    e instanceof TypeError ||
    (e instanceof Error && /fetch|network|load failed|connection/i.test(e.message))
  );
}

/** Next's redirect()/notFound() surface as errors with a digest; let them through. */
function isRedirectLike(e: unknown) {
  return (
    typeof e === "object" &&
    e !== null &&
    "digest" in e &&
    typeof (e as { digest: unknown }).digest === "string" &&
    /^NEXT_(REDIRECT|HTTP_ERROR_FALLBACK|NOT_FOUND)/.test((e as { digest: string }).digest)
  );
}
