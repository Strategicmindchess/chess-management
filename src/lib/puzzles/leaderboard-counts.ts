import { prisma } from "@/lib/prisma";
import { getCurrentPeriod } from "@/lib/leaderboard-period";

export type SmcPuzzleCount = { solved: number; attempts: number };

/**
 * SMC website puzzles per student between two moments. Each puzzle counts
 * once, on its first solve; solving the same one again adds nothing. Tries =
 * those solves plus every wrong answer.
 */
export async function smcPuzzleCounts(studentProfileIds: string[], from?: Date, to?: Date) {
  const out = new Map<string, SmcPuzzleCount>();
  if (!studentProfileIds.length) return out;
  const during = from || to ? { gte: from, lte: to } : undefined;
  const [solved, wrong] = await Promise.all([
    prisma.puzzleScore.groupBy({ by: ["studentProfileId"], where: { studentProfileId: { in: studentProfileIds }, solvedAt: during }, _count: { _all: true } }),
    prisma.puzzleAttempt.groupBy({ by: ["studentProfileId"], where: { studentProfileId: { in: studentProfileIds }, status: "FAILED", finishedAt: during }, _count: { _all: true } }),
  ]);
  const row = (id: string) => {
    let r = out.get(id);
    if (!r) out.set(id, (r = { solved: 0, attempts: 0 }));
    return r;
  };
  for (const s of solved) {
    const r = row(s.studentProfileId!);
    r.solved += s._count._all;
    r.attempts += s._count._all;
  }
  for (const w of wrong) row(w.studentProfileId!).attempts += w._count._all;
  return out;
}

const REFRESH_EVERY_MS = 15 * 60_000;
let queuedSlot = -1;

/**
 * A student finished a puzzle: bring the leaderboard up to date soon. All
 * puzzles of the same quarter of an hour share one refresh, so a busy evening
 * of solving doesn't start hundreds of them.
 */
export async function refreshLeaderboardSoon() {
  const slot = Math.floor(Date.now() / REFRESH_EVERY_MS);
  if (slot === queuedSlot) return;
  queuedSlot = slot;
  try {
    const { leaderboardCalcQueue } = await import("@/workers/leaderboard.queues");
    const delay = (slot + 1) * REFRESH_EVERY_MS - Date.now();
    for (const periodType of ["WEEKLY", "MONTHLY"] as const) {
      const { periodStart, periodEnd } = getCurrentPeriod(periodType);
      await leaderboardCalcQueue.add(
        "calc-leaderboard",
        { periodType, periodStart: periodStart.toISOString(), periodEnd: periodEnd.toISOString() },
        { delay, jobId: `smc-puzzles-${periodType}-${slot}` },
      );
    }
  } catch (e) {
    queuedSlot = -1;
    console.warn("[puzzles] could not queue a leaderboard refresh:", e);
  }
}
