import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { Role } from "@/lib/enums";
import { readAuthCookies, resolveSession } from "@/services/auth/session";

/**
 * Who is calling a route handler, or null. Unlike `verifySession` it never
 * redirects, so images and scheduled calls get a plain 401 instead of the
 * login page.
 */
export async function getApiSession() {
  try {
    const { accessToken, refreshToken } = await readAuthCookies();
    return (await resolveSession(accessToken, refreshToken)) ?? null;
  } catch (error) {
    console.error("[api-access] session check failed:", error instanceof Error ? error.message : error);
    return null;
  }
}

/** Compares in constant time. An unset secret never matches anything. */
export function secretMatches(given: unknown, expected: string | undefined) {
  if (!expected || typeof given !== "string" || !given) return false;
  const digest = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

/**
 * Scheduled jobs send `Authorization: Bearer <CRON_SECRET>` (Vercel does this
 * by itself). A logged-in admin may also open the link by hand.
 */
export async function canRunCron(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  if (header.startsWith("Bearer ") && secretMatches(header.slice(7), process.env.CRON_SECRET)) return true;
  return (await getApiSession())?.role === Role.ADMIN;
}
