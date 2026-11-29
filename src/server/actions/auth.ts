"use server";

import { cookies } from "next/headers";
import { refresh } from "next/cache";
import { LOCALE_COOKIE, toLocale } from "@/lib/i18n/config";
import { prisma } from "../db";
import { revokeSessionAndClear, getSession } from "../auth/session";
import { setUserLocale } from "../services/users";
import type { ActionResult } from "./result";

export async function logoutAction(): Promise<ActionResult<null>> {
  await revokeSessionAndClear();
  refresh();
  return { ok: true, data: null };
}

/** Switch UI language ("ml" | "en"). Works logged-out too (cookie); persisted on the user if logged in. */
export async function setLocaleAction(locale: string): Promise<ActionResult<{ locale: string }>> {
  const l = toLocale(locale);
  (await cookies()).set(LOCALE_COOKIE, l, { path: "/", maxAge: 365 * 24 * 3600, sameSite: "lax" });
  const s = await getSession();
  if (s) await setUserLocale(prisma, s.userId, l).catch(() => undefined);
  refresh();
  return { ok: true, data: { locale: l } };
}
