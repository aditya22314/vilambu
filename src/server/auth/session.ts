import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { MemberRole } from "@/generated/prisma/enums";
import { prisma } from "../db";
import { AppError } from "../errors";
import { isAdminPhone } from "../services/users";
import { SESSION_COOKIE, SESSION_MAX_AGE_S, signSessionToken, verifySessionToken } from "./token";

export { SESSION_COOKIE };

export const sessionCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: SESSION_MAX_AGE_S,
};

/** Sets the session cookie (Route Handlers / Server Actions only). */
export async function setSessionCookie(userId: string, sessionVersion = 0) {
  const token = await signSessionToken(userId, new Date(), sessionVersion);
  (await cookies()).set(SESSION_COOKIE, token, sessionCookieOptions);
}

/**
 * Logout: revokes every token issued to this user so far (all devices) and clears the cookie.
 * A stolen cookie therefore stops working as soon as the owner logs out.
 */
export async function revokeSessionAndClear() {
  const s = await getSession();
  if (s) {
    await prisma.user
      .updateMany({ where: { id: s.userId }, data: { sessionVersion: { increment: 1 } } })
      .catch(() => undefined);
  }
  await clearSessionCookie();
}

export async function clearSessionCookie() {
  (await cookies()).set(SESSION_COOKIE, "", { ...sessionCookieOptions, maxAge: 0 });
}

/** { userId } from the cookie, or null. Does not hit the DB. */
export const getSession = cache(async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return verifySessionToken(token);
});

export type CurrentUser = NonNullable<Awaited<ReturnType<typeof loadUser>>> & { isAdmin: boolean };

async function loadUser(userId: string) {
  return prisma.user.findUnique({
    where: { id: userId },
    include: {
      worker: true,
      memberships: { include: { caterer: true }, orderBy: { createdAt: "asc" } },
    },
  });
}

/** Current user (with worker profile + memberships), or null. Deleted users count as logged out. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const s = await getSession();
  if (!s) return null;
  const user = await loadUser(s.userId);
  if (!user || user.deletedAt) return null;
  if (user.sessionVersion !== s.sessionVersion) return null; // revoked (logout elsewhere)
  return { ...user, isAdmin: isAdminPhone(user.phone) };
});

/** For actions / route handlers: throws AppError("UNAUTHENTICATED"). */
export async function requireUser(): Promise<CurrentUser> {
  const u = await getCurrentUser();
  if (!u) throw new AppError("UNAUTHENTICATED");
  return u;
}

/** For pages: redirects to /login?next=... */
export async function requireUserOrRedirect(next: string): Promise<CurrentUser> {
  const u = await getCurrentUser();
  if (!u) redirect(`/login?next=${encodeURIComponent(next)}`);
  return u;
}

/** Requires a worker profile; pages redirect to /onboarding. */
export async function requireWorkerOrRedirect(next: string): Promise<CurrentUser> {
  const u = await requireUserOrRedirect(next);
  if (!u.worker) redirect(`/onboarding?next=${encodeURIComponent(next)}`);
  return u;
}

/**
 * Checks the current user is a member of `catererId` with one of `roles`.
 * Throws UNAUTHENTICATED / FORBIDDEN.
 */
export async function requireCatererMember(
  catererId: string,
  roles: readonly MemberRole[] = ["OWNER", "SUPERVISOR"],
) {
  const user = await requireUser();
  const member = user.memberships.find((m) => m.catererId === catererId);
  if (!member || !roles.includes(member.role)) throw new AppError("FORBIDDEN");
  return { user, member, caterer: member.caterer };
}

export async function requireAdmin(): Promise<CurrentUser> {
  const user = await requireUser();
  if (!user.isAdmin) throw new AppError("FORBIDDEN");
  return user;
}
