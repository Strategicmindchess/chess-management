import { requireRole } from "@/lib/dal";
import { Role } from "@/lib/enums";
import { getStudentAssignmentProgress } from "@/actions/assignment-actions";
import { prisma } from "@/lib/prisma";
import { getCachedStudentChocolateStatus } from "@/actions/chocolate-actions";
import { getLeaderboard, getStudentLeaderboardEntry } from "@/actions/leaderboard/leaderboard-actions";
import { StudentDashboardView } from "@/components/student/dashboard-view";
import { MemberDashboard } from "@/components/student/member-dashboard";
import { getActivePuzzle, getPuzzleSettings, startPuzzle, type PuzzleView } from "@/lib/puzzles/service";

export const dynamic = "force-dynamic";

/**
 * The puzzle shown on the dashboard card: the unfinished one, or a fresh one
 * at the level the student played last. A puzzle that is never touched costs
 * nothing (it is simply replaced when the level changes).
 */
async function dashboardPuzzle(userId: string, studentProfileId: string) {
  const settings = await getPuzzleSettings();
  const levels = settings.levels.map((l) => ({ key: l.key, label: l.label, enabled: l.enabled }));
  if (!settings.systemEnabled) return { levels, puzzle: null as PuzzleView | null, enabled: false };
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

/** Leaderboard/rating are nice-to-have on the dashboard: never let them break the page. */
async function safe<T>(p: Promise<T>, fallback: T): Promise<T> {
  try {
    return await p;
  } catch {
    return fallback;
  }
}

export default async function StudentDashboardPage() {
  const user = await requireRole([Role.STUDENT]);

  // Member view: user is signed up but not yet enrolled in any batch.
  if (!user.hasBatch) {
    return <MemberDashboard firstName={user.name.split(" ")[0]} />;
  }

  const studentProfile = await prisma.studentProfile.findUnique({
    where: { userId: user.id },
    select: { id: true }
  });

  if (!studentProfile) {
    return <div className="p-6 text-[#1a1714] dark:text-white">Profile not found.</div>;
  }

  const [progress, chocolateStatus, leaderboard, myEntry, puzzleCard] = await Promise.all([
    getStudentAssignmentProgress(studentProfile.id),
    getCachedStudentChocolateStatus(studentProfile.id),
    safe(getLeaderboard("MONTHLY"), null),
    safe(getStudentLeaderboardEntry(studentProfile.id, "MONTHLY"), null),
    safe(dashboardPuzzle(user.id, studentProfile.id), null),
  ]);

  return (
    <StudentDashboardView
      progress={progress}
      chocolateStatus={chocolateStatus ?? null}
      leaderboardEntries={leaderboard?.entries ?? []}
      myEntry={myEntry?.entry ?? null}
      puzzleCard={puzzleCard}
    />
  );
}
