import "server-only";
import { prisma } from "@/lib/prisma";
import { getActivePuzzle, getPuzzleSettings, startPuzzle, type PuzzleView } from "@/lib/puzzles/service";

export type DashboardPuzzle = { levels: { key: string; label: string; enabled: boolean }[]; puzzle: PuzzleView | null; enabled: boolean };

/**
 * The puzzle shown on the dashboard card (students and coaches): the unfinished
 * one, or a fresh one at the level played last. A puzzle that is never touched
 * costs nothing (it is simply replaced when the level changes).
 */
export async function dashboardPuzzle(userId: string, studentProfileId: string | null): Promise<DashboardPuzzle> {
  const settings = await getPuzzleSettings();
  const levels = settings.levels.map((l) => ({ key: l.key, label: l.label, enabled: l.enabled }));
  if (!settings.systemEnabled) return { levels, puzzle: null, enabled: false };
  let puzzle = await getActivePuzzle(userId);
  if (!puzzle) {
    const last = await prisma.puzzleAttempt.findFirst({
      where: { userId },
      orderBy: { startedAt: "desc" },
      select: { level: true },
    });
    const enabled = settings.levels.filter((l) => l.enabled);
    const level = enabled.find((l) => l.key === last?.level) ?? enabled.find((l) => l.key === "EASY") ?? enabled[0];
    if (level) puzzle = await startPuzzle({ userId, studentProfileId }, level.key).catch(() => null);
  }
  return { levels, puzzle, enabled: true };
}
