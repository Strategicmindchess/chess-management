import { requireRole } from "@/lib/dal";
import { Role } from "@/lib/enums";
import { getStudentAssignmentProgress } from "@/actions/assignment-actions";
import { prisma } from "@/lib/prisma";
import { getCachedStudentChocolateStatus } from "@/actions/chocolate-actions";
import { getLeaderboard, getStudentLeaderboardEntry } from "@/actions/leaderboard/leaderboard-actions";
import { StudentDashboardView } from "@/components/student/dashboard-view";
import { MemberDashboard } from "@/components/student/member-dashboard";

export const dynamic = "force-dynamic";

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

  const [progress, chocolateStatus, leaderboard, myEntry] = await Promise.all([
    getStudentAssignmentProgress(studentProfile.id),
    getCachedStudentChocolateStatus(studentProfile.id),
    safe(getLeaderboard("MONTHLY"), null),
    safe(getStudentLeaderboardEntry(studentProfile.id, "MONTHLY"), null),
  ]);

  return (
    <StudentDashboardView
      progress={progress}
      chocolateStatus={chocolateStatus ?? null}
      leaderboardEntries={leaderboard?.entries ?? []}
      myEntry={myEntry?.entry ?? null}
    />
  );
}
