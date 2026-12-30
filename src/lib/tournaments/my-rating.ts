import "server-only";
import { prisma } from "@/lib/prisma";

/** One player's SMC rating for the dashboard: the kind they played last, and what their last tournament of it changed. */
export type MyRating = { kind: "RAPID" | "BLITZ" | null; rating: number; change: number };

/** `only`: the Rapid rating even if they played Blitz last (kind is null before their first game of it). */
export async function myRating(userId: string, only?: "RAPID"): Promise<MyRating> {
  const [row, last] = await Promise.all([
    prisma.swissRating.findUnique({
      where: { userId },
      select: { rapidRating: true, rapidGames: true, blitzRating: true, blitzGames: true },
    }),
    prisma.$queryRaw<{ kind: string; change: number }[]>`
      SELECT t.kind, SUM(CASE WHEN g."whiteId" = p.id THEN g."whiteDiff" ELSE g."blackDiff" END)::int AS change
      FROM swiss_players p
      JOIN swiss_tournaments t ON t.id = p."tournamentId"
      JOIN swiss_games g ON g."tournamentId" = t.id AND (g."whiteId" = p.id OR g."blackId" = p.id) AND g."whiteDiff" IS NOT NULL
      WHERE p."userId" = ${userId} AND (${!only} OR t.kind = 'RAPID')
      GROUP BY t.id
      ORDER BY t."startsAt" DESC
      LIMIT 1`,
  ]);
  if (only) return { kind: row?.rapidGames ? "RAPID" : null, rating: row?.rapidRating ?? 1500, change: last[0]?.change ?? 0 };
  if (!row || row.rapidGames + row.blitzGames === 0) return { kind: null, rating: 1500, change: 0 };
  const kind = last[0]?.kind === "BLITZ" || (!last[0] && row.rapidGames === 0) ? "BLITZ" : "RAPID";
  return { kind, rating: kind === "BLITZ" ? row.blitzRating : row.rapidRating, change: last[0]?.change ?? 0 };
}
