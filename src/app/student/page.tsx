import { requireRole } from "@/lib/dal";
import { Role } from "@/lib/enums";
import { getStudentAssignmentProgress } from "@/actions/assignment-actions";
import { prisma } from "@/lib/prisma";
import { getCachedStudentChocolateStatus } from "@/actions/chocolate-actions";
import { getLeaderboard } from "@/actions/leaderboard/leaderboard-actions";
import { StudentDashboardView } from "@/components/student/dashboard-view";
import { StudentSpotlight } from "@/components/spotlight/student-spotlight";
import { MemberDashboard, type NextTournaments } from "@/components/student/member-dashboard";
import { dashboardPuzzle } from "@/lib/puzzles/dashboard";
import { solverFor } from "@/lib/puzzles/service";
import { myRating } from "@/lib/tournaments/my-rating";

export const dynamic = "force-dynamic";

/** The next Rapid and the next Blitz SMC tournament, for the member dashboard buttons. */
async function nextTournamentsByKind(): Promise<NextTournaments> {
  const next = (kind: string) =>
    prisma.swissTournament.findFirst({
      where: { kind, status: { in: ["SCHEDULED", "RUNNING"] }, classSessionId: null },
      orderBy: { startsAt: "asc" },
      select: { id: true, startsAt: true, timeControl: true, status: true },
    });
  const [r, b] = await Promise.all([next("RAPID"), next("BLITZ")]);
  const view = (t: typeof r) => t && { id: t.id, startsAt: t.startsAt.toISOString(), timeControl: t.timeControl, live: t.status === "RUNNING" };
  return { rapid: view(r), blitz: view(b) };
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
    const [tournaments, rating, puzzleCard] = await Promise.all([
      safe(nextTournamentsByKind(), { rapid: null, blitz: null }),
      safe(myRating(user.id), null),
      safe(
        solverFor(user.id).then((s) => dashboardPuzzle(user.id, s.studentProfileId)),
        null,
      ),
    ]);
    return (
      <>
        <StudentSpotlight />
        <MemberDashboard firstName={user.name.split(" ")[0]} tournaments={tournaments} rating={rating} puzzleCard={puzzleCard} />
      </>
    );
  }

  const studentProfile = await prisma.studentProfile.findUnique({
    where: { userId: user.id },
    select: { id: true }
  });

  if (!studentProfile) {
    return <div className="p-6 text-[#1a1714] dark:text-white">Profile not found.</div>;
  }

  const [progress, chocolateStatus, leaderboard, rating, puzzleCard] = await Promise.all([
    getStudentAssignmentProgress(studentProfile.id),
    getCachedStudentChocolateStatus(studentProfile.id),
    safe(getLeaderboard("MONTHLY"), null),
    safe(myRating(user.id, "RAPID"), null),
    safe(dashboardPuzzle(user.id, studentProfile.id), null),
  ]);

  return (
    <>
      <StudentSpotlight />
      <StudentDashboardView
        progress={progress}
        chocolateStatus={chocolateStatus ?? null}
        leaderboardEntries={leaderboard?.entries ?? []}
        rating={rating}
        puzzleCard={puzzleCard}
      />
    </>
  );
}
