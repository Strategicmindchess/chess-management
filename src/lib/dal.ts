import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { isDynamicServerError } from "next/dist/client/components/hooks-server-context";
import { prisma } from "@/lib/prisma";
import { Role } from "@/lib/enums";
import { ROLE_HOME_PATH } from "@/lib/constants";
import { readAuthCookies, resolveSession } from "@/services/auth/session";

/**
 * Optimistic + authoritative session check. Reads the access/refresh cookies
 * and resolves the current identity. Redirects to /login when there is no
 * valid session. Memoized per request with React's `cache` so it is cheap to
 * call from multiple places.
 */
export const verifySession = cache(async () => {
  let session = null;
  try {
    const { accessToken, refreshToken } = await readAuthCookies();
    session = await resolveSession(accessToken, refreshToken);
  } catch (error) {
    if (isDynamicServerError(error)) throw error;
    console.error("Error verifying session:", error);
  }

  if (!session) {
    redirect("/login");
  }

  return session;
});

/**
 * Fetches the authenticated user's minimal profile from the database.
 * This is the "secure" check recommended by the Next.js auth guide: it
 * validates against the database, not just the cookie's contents.
 */
export const getCurrentUser = cache(async () => {
  const session = await verifySession();

  let user = null;
  try {
    user = await prisma.user.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        phone: true,
        isActive: true,
        studentProfile: {
          select: {
            enrollments: { select: { id: true }, take: 1 },
          },
        },
      },
    });
  } catch (error) {
    console.error("Error fetching current user:", error);
  }

  if (!user || !user.isActive) {
    redirect("/api/auth/clear-session");
  }

  const hasBatch = Boolean(user.studentProfile?.enrollments?.length);
  const { studentProfile: _omit, ...rest } = user;

  return { ...rest, hasBatch };
});

/**
 * Guards a Server Component/Server Action/Route Handler so that only the
 * given roles may proceed. Anyone else is redirected to their own dashboard.
 */
/**
 * Student pages that only make sense inside a batch (classes, assignments,
 * leaderboard, passport, certificates). Members (signed up, no batch yet)
 * are sent back to their member dashboard.
 */
export async function requireEnrolledStudent() {
  const user = await requireRole([Role.STUDENT]);
  if (!user.hasBatch) redirect(ROLE_HOME_PATH[Role.STUDENT]);
  return user;
}

export async function requireRole<T extends Role>(allowedRoles: readonly T[]) {
  const user = await getCurrentUser();

  if (!allowedRoles.includes(user.role as T)) {
    redirect(ROLE_HOME_PATH[user.role]);
  }

  return user;
}

