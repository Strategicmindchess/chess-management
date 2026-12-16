"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarDays, Video, UserRound } from "lucide-react";
import { useStudentMyClasses } from "@/hooks/use-student-my-classes";
import { formatClassTiming, getClassDateLabel, isClassLive } from "@/lib/timezone";

export function StudentDashboardClasses() {
  const { data, isLoading, error } = useStudentMyClasses();
  const router = useRouter();
  const displayInstances = [...(data?.todayInstances ?? []), ...(data?.upcomingInstances ?? [])].slice(0, 2);

  return (
    <div className="smc-card flex flex-col !rounded-[22px] p-5 sm:p-6">
      <div className="flex items-center gap-3">
        <CalendarDays className="h-7 w-7 shrink-0 text-[#1a1714] dark:text-slate-300" strokeWidth={1.8} />
        <h2 className="text-[19px] font-bold text-[#1a1714] dark:text-white sm:text-[23px]">Today&apos;s Class</h2>
      </div>

      <div className="mt-4 flex flex-1 flex-col gap-3">
        {error ? (
          <p className="text-[15px] text-red-600">Unable to load classes. Please refresh or try again.</p>
        ) : isLoading ? (
          <p className="text-[15px] text-[#7a6e62]">Loading classes...</p>
        ) : displayInstances.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center rounded-2xl bg-[#f8f3ec] py-8 text-[#7a6e62] dark:bg-white/5">
            <CalendarDays className="mb-2 h-9 w-9 opacity-40" />
            <p className="text-[15px] font-medium">No upcoming classes in the next 3 days.</p>
          </div>
        ) : (
          displayInstances.map((instance) => {
            const cancelled = instance.status === "CANCELLED";
            const isLive = !cancelled && isClassLive(instance.date, instance.startTime, instance.endTime);
            const badge = cancelled
              ? { text: "Cancelled", cls: "bg-[#fde8e8] text-[#b42318]" }
              : isLive
                ? { text: "Live Now", cls: "bg-[#e3f4e1] text-[#1f7a32]" }
                : { text: getClassDateLabel(instance.date) || "Upcoming", cls: "bg-[#ede7fb] text-[#5b3cc4]" };

            return (
              <div
                key={instance.id}
                className={`flex flex-col items-start gap-4 rounded-2xl p-4 sm:flex-row sm:items-center lg:flex-col lg:items-start 2xl:flex-row 2xl:items-center ${isLive ? "bg-[#f6f5ea] dark:bg-emerald-500/5" : "bg-transparent"}`}
              >
                <div className="flex w-full min-w-0 flex-1 items-center gap-4">
                  <span className={`inline-flex min-w-[96px] shrink-0 items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-[14px] font-bold ${badge.cls}`}>
                    {isLive && <span className="h-2 w-2 rounded-full bg-[#16a34a]" />}
                    {badge.text}
                  </span>
                  <div className="min-w-0 border-l-2 border-[#e0a43a] pl-4">
                    <p className="whitespace-nowrap text-[13px] text-[#1a1714] dark:text-slate-300">{formatClassTiming(instance.startTime, instance.endTime)}</p>
                    <p className="truncate text-[17px] font-bold text-[#1a1714] dark:text-white">{instance.batch.name}</p>
                    <p className="mt-0.5 flex items-center gap-1.5 truncate text-[13px] text-[#4a4038] dark:text-slate-400">
                      <UserRound className="h-4 w-4 shrink-0" />
                      Coach {instance.batch.coach?.user?.name || "Unassigned"}
                    </p>
                  </div>
                </div>

                {!cancelled && (
                  isLive ? (
                    <a
                      href={instance.meetLinkOverride || instance.batch.meetLink || "#"}
                      target="_blank"
                      rel="noopener noreferrer"
                      // Meet opens in a new tab; this tab becomes the live classroom.
                      onClick={() => router.push(`/student/classroom/${instance.id}`)}
                      className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-gradient-to-b from-[#e0a032] to-[#c98516] px-5 text-[15px] font-bold text-white shadow-[0_6px_14px_-6px_rgba(180,110,10,0.7)] transition hover:brightness-105"
                    >
                      <Video className="h-5 w-5" /> Join Class
                    </a>
                  ) : (
                    <Link
                      href="/student/my-classes"
                      className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-full border border-[#1a1714]/70 px-5 text-[14px] font-semibold text-[#1a1714] transition hover:bg-[#f4ebde] dark:border-white/30 dark:text-slate-200"
                    >
                      <CalendarDays className="h-4 w-4" /> View All Classes
                    </Link>
                  )
                )}
              </div>
            );
          })
        )}
      </div>

      {!isLoading && !error && displayInstances.every((i) => i.status === "CANCELLED" || isClassLive(i.date, i.startTime, i.endTime)) && (
        <Link href="/student/my-classes" className="mt-3 inline-flex items-center gap-2 self-start text-[14px] font-medium text-[#1a1714] hover:text-[#a87412] dark:text-slate-200">
          <CalendarDays className="h-4 w-4" /> View All Classes
        </Link>
      )}
    </div>
  );
}
