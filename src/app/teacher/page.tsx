import { requireRole } from "@/lib/dal";
import { Role } from "@/lib/enums";
import { getAssignmentReport } from "@/actions/assignment-actions";
import { Suspense } from "react";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { TodayBatches, TodayBatchesSkeleton } from "./today-batches";
import type { PodiumCoach } from "@/components/coach/coach-leaderboard-podium";
import { CoachDashboardView } from "@/components/coach/coach-dashboard-view";
import { StudentSpotlight } from "@/components/spotlight/student-spotlight";
import { prisma } from "@/lib/prisma";
import { dashboardPuzzle } from "@/lib/puzzles/dashboard";
import { getISTDayBounds, getISTCurrentMinutes, TIME_ZONE } from "@/lib/timezone";

export const dynamic = "force-dynamic";

/** Optional dashboard widgets must never take the whole page down. */
async function safe<T>(p: Promise<T>, fallback: T): Promise<T> {
  try {
    return await p;
  } catch {
    return fallback;
  }
}

function greeting() {
  const h = Math.floor(getISTCurrentMinutes() / 60);
  if (h < 12) return "Good Morning";
  if (h < 17) return "Good Afternoon";
  return "Good Evening";
}

export default async function TeacherDashboardPage() {
  const user = await requireRole([Role.TEACHER]);
  const firstName = user.name.split(" ")[0];

  const now = new Date();
  const month = formatInTimeZone(now, TIME_ZONE, "yyyy-MM");
  const monthStart = fromZonedTime(`${month}-01T00:00:00`, TIME_ZONE);
  const { today, tomorrow } = getISTDayBounds();

  const [reportData, coachProfile, puzzleCard] = await Promise.all([
    getAssignmentReport() as Promise<any>,
    prisma.coachProfile.findUnique({ where: { userId: user.id }, select: { id: true } }),
    safe(dashboardPuzzle(user.id, null), null),
  ]);
  const summary =
    reportData?.success && reportData.summary ? reportData.summary : { totalStudents: 0, completedAll: 0, missing: 0 };

  const [todaysClasses, topEntries, myEntry, penalties] = coachProfile
    ? await Promise.all([
        safe(
          prisma.classInstance.findMany({
            where: {
              OR: [
                { coachProfileId: coachProfile.id },
                { coachProfileId: null, batch: { coachProfileId: coachProfile.id, isActive: true } },
              ],
              date: { gte: today, lt: tomorrow },
              status: "SCHEDULED",
            } as any,
            include: { batch: { include: { students: true } } },
            orderBy: { startTime: "asc" },
          }),
          [],
        ),
        safe(
          prisma.coachLeaderboardEntry.findMany({
            where: { month },
            orderBy: [{ totalScore: "desc" }, { coachProfileId: "asc" }],
            take: 3,
            include: { coach: { include: { user: { select: { name: true } } } } },
          }),
          [],
        ),
        safe(
          prisma.coachLeaderboardEntry.findUnique({
            where: { coachProfileId_month: { coachProfileId: coachProfile.id, month } },
            select: { classQualityScore: true, totalFeedbackCount: true },
          }),
          null,
        ),
        safe(
          prisma.classLog.aggregate({
            where: { coachProfileId: coachProfile.id, date: { gte: monthStart }, penaltyAmount: { gt: 0 } },
            _sum: { penaltyAmount: true },
            _count: { _all: true },
          }),
          null,
        ),
      ])
    : [[], [], null, null];

  const formattedClasses = todaysClasses.map((c: any) => ({
    id: c.id,
    batchId: c.batchId,
    batchName: c.batch.name,
    batchCode: c.batch.code,
    startTime: c.startTime,
    endTime: c.endTime,
    studentCount: c.batch.students.length,
    reminderSentAt: c.reminderSentAt,
    status: c.status,
  }));

  const podium: PodiumCoach[] = topEntries.map((e: any, i: number) => ({
    rank: i + 1,
    name: e.coach.user.name,
    totalScore: e.totalScore,
  }));

  // Class quality is stored 0–100; show it on a 5-point scale like the design.
  const quality = myEntry ? Math.round((myEntry.classQualityScore / 20) * 10) / 10 : null;
  const penaltyCount = penalties?._count?._all ?? 0;
  const penaltyTotal = penalties?._sum?.penaltyAmount ?? 0;

  return (
    <>
      <StudentSpotlight />
      <CoachDashboardView
        greeting={greeting()}
        firstName={firstName}
        dateLabel={formatInTimeZone(now, TIME_ZONE, "EEE, d MMM yyyy")}
        summary={summary}
        podium={podium}
        quality={quality}
        penaltyCount={penaltyCount}
        penaltyTotal={penaltyTotal}
        formattedClasses={formattedClasses}
        puzzleCard={puzzleCard}
        classesSlot={
          <Suspense fallback={<TodayBatchesSkeleton />}>
            <TodayBatches coachUserId={user.id} />
          </Suspense>
        }
      />
    </>
  );
}
