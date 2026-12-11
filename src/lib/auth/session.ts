import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createSession, deleteSession, roleAtLeast, ROLE_LABEL, SESSION_COOKIE, userForToken, type Role, type User } from "./core";

export const sessionToken = async () => (await cookies()).get(SESSION_COOKIE)?.value ?? null;

/** The signed-in user for this request, or null. Cached per request. */
export const currentUser = cache(async (): Promise<User | null> => userForToken(await sessionToken()));

/** For pages: send signed-out visitors to the sign-in page, and enforce a minimum role. */
export async function requirePageUser(role: Role = "viewer"): Promise<User> {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (!roleAtLeast(user.role, role)) redirect("/?error=" + encodeURIComponent(`That page needs the ${ROLE_LABEL[role]} role.`));
  return user;
}

/**
 * For server actions: throws (shown as an error notice) instead of redirecting.
 * A user on a one-time password may only change it: server actions POST to the current page's path,
 * so the middleware's path check alone can't stop them. Pass allowPasswordChange for that one action.
 */
export async function requireRole(role: Role, opts: { allowPasswordChange?: boolean } = {}): Promise<User> {
  const user = await currentUser();
  if (!user) throw new Error("Your session has ended. Sign in again.");
  if (user.mustChangePassword && !opts.allowPasswordChange) throw new Error("Choose a new password before doing anything else.");
  if (!roleAtLeast(user.role, role)) {
    throw new Error(user.role === "viewer" ? "You have view-only access. Ask an admin for the Member role to make changes." : `This needs the ${ROLE_LABEL[role]} role.`);
  }
  return user;
}

export async function startSession(userId: string) {
  const { token, expiresAt } = createSession(userId);
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1",
    path: "/",
    expires: expiresAt,
  });
}

export async function endSession() {
  const token = await sessionToken();
  if (token) deleteSession(token);
  (await cookies()).delete(SESSION_COOKIE);
}
