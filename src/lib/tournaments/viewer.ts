import "server-only";

import { getCurrentUser, verifySession } from "@/lib/dal";
import { prisma } from "@/lib/prisma";

export type TournamentUser = { id: string; name: string; role: string };

const FRESH_MS = 60_000;
const KEEP_MS = 10 * 60_000;

const g = globalThis as unknown as { __smcTournamentUsers?: Map<string, { at: number; user: TournamentUser; checking: boolean }> };
const users = (g.__smcTournamentUsers ??= new Map());

/**
 * Who is asking, for the tournament pages' many small requests (every move,
 * every live update). The login itself is checked on every request; the
 * account's name, role and "still active" come from the database once a
 * minute, behind the scenes, so a move never waits for them.
 */
export async function tournamentUser(): Promise<TournamentUser> {
  const session = await verifySession();
  const hit = users.get(session.userId);
  const age = hit ? Date.now() - hit.at : Infinity;
  if (hit && age < KEEP_MS && hit.user.role === session.role) {
    if (age > FRESH_MS && !hit.checking) {
      hit.checking = true;
      void prisma.user
        .findUnique({ where: { id: session.userId }, select: { id: true, name: true, role: true, isActive: true } })
        .then((u) => {
          if (!u || !u.isActive) users.delete(session.userId);
          else users.set(u.id, { at: Date.now(), user: { id: u.id, name: u.name, role: u.role }, checking: false });
        })
        .catch(() => {
          hit.checking = false;
        });
    }
    return hit.user;
  }
  const u = await getCurrentUser(); // sends deactivated accounts to the login page
  const user = { id: u.id, name: u.name, role: u.role as string };
  if (users.size > 5000) users.clear();
  users.set(u.id, { at: Date.now(), user, checking: false });
  return user;
}
