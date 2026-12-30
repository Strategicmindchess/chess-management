import { prisma } from "@/lib/prisma";
import { getISTDayBounds, isClassLive, isClassPast, formatClassTiming } from "@/lib/timezone";
import { CalendarDays, ArrowRight, Users } from "lucide-react";
import Link from "next/link";
import { JoinClassButton } from "./join-class-button";
import { NotifyStudentsButton } from "@/components/coach/notify-students-button";

export async function TodayBatches({ coachUserId }: { coachUserId: string }) {
  const { today, tomorrow } = getISTDayBounds();

  const coachProfile = await prisma.coachProfile.findUnique({
    where: { userId: coachUserId },
  });

  if (!coachProfile) {
    return <div className="text-slate-500">Coach profile not found.</div>;
  }

  const todaysClasses = await prisma.classInstance.findMany({
    where: {
      OR: [
        { coachProfileId: coachProfile.id },
        { coachProfileId: null, batch: { coachProfileId: coachProfile.id, isActive: true } }
      ],
      date: { gte: today, lt: tomorrow },
      status: "SCHEDULED",
    } as any,
    include: {
      batch: {
        include: {
          students: {
            where: { student: { user: { isActive: true } } },
            include: {
              student: {
                include: {
                  user: { select: { id: true, name: true, email: true, phone: true } },
                },
              },
            },
          },
        },
      },
    },
    orderBy: { startTime: "asc" },
  });

  return (
    <div className="smc-card flex h-full flex-col p-5 sm:p-6">
      <div className="mb-5 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <CalendarDays className="h-7 w-7 shrink-0 text-[#1a1714]" strokeWidth={1.6} />
          <h2 className="smc-serif text-[22px] font-bold sm:text-[26px]">Today&apos;s Classes</h2>
        </div>
        <Link href="/teacher/batches" className="flex shrink-0 items-center gap-1.5 text-[15px] font-semibold text-[#1a1714] hover:text-[#a87412]">
          View All <ArrowRight className="h-4 w-4" />
        </Link>
      </div>

      <div className="flex flex-1 flex-col gap-3">
        {todaysClasses.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-[#e7dac6] bg-[#fbf6ee] py-10 text-center">
            <CalendarDays className="mb-2 h-9 w-9 text-[#c9b597]" />
            <p className="font-medium text-[#7a6e62]">No classes scheduled for today.</p>
          </div>
        ) : (
          todaysClasses.map((cls) => {
            const isLive = isClassLive(cls.date, cls.startTime, cls.endTime);
            const isPast = !isLive && isClassPast(cls.date, cls.endTime);

            return (
              <div
                key={cls.id}
                className={`flex flex-col gap-4 rounded-2xl p-4 sm:flex-row sm:flex-wrap sm:items-center ${isLive ? "bg-[#f8eedd]" : "bg-transparent"}`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-4 sm:min-w-[250px]">
                  <span
                    className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-bold ${
                      isLive
                        ? "bg-[#e3f4e1] text-[#1d7a35]"
                        : isPast
                          ? "bg-[#efe7dc] text-[#7a6e62]"
                          : "bg-[#ece6f7] text-[#5b4a99]"
                    }`}
                  >
                    {isLive && <span className="h-2 w-2 animate-pulse rounded-full bg-[#22a447]" />}
                    {isLive ? "Live Now" : isPast ? "Done" : "Upcoming"}
                  </span>
                  <div className="min-w-0 border-l-2 border-[#e0a43a] pl-4">
                    <p className="whitespace-nowrap text-[13px] font-medium text-[#4a4038]">{formatClassTiming(cls.startTime, cls.endTime)}</p>
                    <p className="line-clamp-2 break-words text-[17px] font-bold leading-snug text-[#1a1714]">{cls.batch.name}</p>
                    <p className="mt-0.5 flex items-center gap-1.5 text-[13px] font-medium text-[#4a4038]">
                      <Users className="h-4 w-4" /> {cls.batch.students.length} Students
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2.5">
                  <NotifyStudentsButton
                    classInstanceId={cls.id}
                    batchId={cls.batchId}
                    batchName={cls.batch.name}
                    batchCode={cls.batch.code}
                    meetLink={(cls.meetLinkOverride || cls.batch.meetLink)}
                    students={cls.batch.students.map((bs) => ({
                      id: bs.student.id,
                      name: bs.student.user?.name || bs.student.parentName || 'Student',
                      phone: bs.student.user?.phone || bs.student.parentPhone || '',
                    }))}
                    initialReminderSentAt={(cls as any).reminderSentAt ?? null}
                    startTime={cls.startTime}
                    endTime={cls.endTime}
                    isToday={true}
                    isCancelled={cls.status === 'CANCELLED'}
                  />
                  {(cls.meetLinkOverride || cls.batch.meetLink) ? (
                    <JoinClassButton meetLink={(cls.meetLinkOverride || cls.batch.meetLink)} classInstanceId={cls.id} highlighted={isLive} />
                  ) : (
                    <span className="rounded-full border border-[#e7dac6] px-4 py-2 text-sm font-semibold text-[#a8957f]">No Link</span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

export function TodayBatchesSkeleton() {
  return (
    <div className="smc-card flex h-full flex-col p-5 sm:p-6">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-2">
          <CalendarDays className="w-5 h-5 text-brand-400/50" />
          <h2 className="smc-serif text-[22px] font-bold sm:text-[26px]">Today&apos;s Classes</h2>
        </div>
      </div>
      <div className="space-y-3 flex-1">
        {[1, 2].map((i) => (
          <div key={i} className="bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-pulse">
            <div className="flex items-center gap-3">
              <div className="w-16 h-6 bg-slate-200 dark:bg-slate-800 rounded-full" />
              <div className="space-y-2">
                <div className="w-24 h-3 bg-slate-200 dark:bg-slate-800 rounded" />
                <div className="w-32 h-4 bg-slate-200 dark:bg-slate-800 rounded" />
                <div className="w-20 h-3 bg-slate-200 dark:bg-slate-800 rounded" />
              </div>
            </div>
            <div className="w-24 h-10 bg-slate-200 dark:bg-slate-800 rounded-md" />
          </div>
        ))}
      </div>
    </div>
  );
}
