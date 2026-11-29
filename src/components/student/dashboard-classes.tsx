"use client";

import Link from "next/link";
import { ArrowRight, CalendarDays } from "lucide-react";
import { useStudentMyClasses } from "@/hooks/use-student-my-classes";
import { formatClassTiming, getClassDateLabel, isClassLive } from "@/lib/timezone";

export function StudentDashboardClasses() {
  const { data, isLoading, error } = useStudentMyClasses();
  const displayInstances = [...(data?.todayInstances ?? []), ...(data?.upcomingInstances ?? [])].slice(0, 4);
  return (
        <div className="lg:col-span-3 rounded-2xl bg-white dark:bg-[#11141c]/50 backdrop-blur-2xl border border-slate-200/90 dark:border-slate-700/50 p-6 flex flex-col relative overflow-hidden shadow-xs hover:shadow-md dark:shadow-[0_8px_30px_rgba(0,0,0,0.4)] transition-all">
          <div className="absolute top-0 left-0 w-64 h-64 bg-blue-500/10 rounded-full blur-[50px] pointer-events-none -z-10" />
          <div className="flex items-center justify-between mb-6 relative z-10">
            <div className="flex items-center gap-2">
              <CalendarDays className="w-5 h-5 text-brand-600 dark:text-blue-400" />
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">Today &amp; Upcoming Classes</h2>
            </div>
            <Link href="/student/my-classes" className="text-sm text-brand-600 hover:text-brand-700 dark:text-blue-400 dark:hover:text-blue-300 flex items-center gap-1 font-semibold">
              View All <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="space-y-3 flex-1 relative z-10">
            {error ? (
              <p className="text-red-500">Unable to load classes. Please refresh or try again.</p>
            ) : isLoading ? (
              <p className="text-slate-400">Loading classes...</p>
            ) : displayInstances.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-slate-400 dark:text-slate-500 bg-slate-50 dark:bg-slate-900/30 rounded-xl border border-dashed border-slate-200 dark:border-slate-800">
                <CalendarDays className="w-10 h-10 mb-3 opacity-30" />
                <p className="font-medium text-sm">No upcoming classes in the next 3 days.</p>
              </div>
            ) : (
              displayInstances.map((instance, idx) => {
                const isLive = instance.status !== 'CANCELLED' && isClassLive(instance.date, instance.startTime, instance.endTime);
                const dateLabel = getClassDateLabel(instance.date);

                return (
                  <div key={instance.id} className="bg-slate-50/80 hover:bg-slate-100/70 dark:bg-slate-900/50 dark:hover:bg-slate-900/80 border border-slate-200/80 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors">
                    <div className="flex items-center gap-3">
                      {instance.status === 'CANCELLED' ? (
                        <div className="px-3 py-1 rounded-full bg-rose-50 text-rose-700 dark:bg-red-500/20 dark:text-red-400 text-xs font-bold border border-rose-200 dark:border-red-500/30">
                          Cancelled
                        </div>
                      ) : isLive ? (
                        <div className="px-3 py-1 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-400 text-xs font-bold border border-emerald-200 dark:border-emerald-500/30">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block mr-1.5 animate-pulse" />
                          Live
                        </div>
                      ) : (
                        <div className="px-3 py-1 rounded-full bg-slate-200/80 text-slate-700 dark:bg-slate-800 dark:text-slate-300 text-xs font-bold border border-slate-300 dark:border-slate-700">
                          {dateLabel}
                        </div>
                      )}

                      <div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mb-0.5 font-medium">{formatClassTiming(instance.startTime, instance.endTime)}</p>
                        <p className="text-slate-900 dark:text-white font-semibold">{instance.batch.name} ({instance.batch.code})</p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex items-center gap-1 font-medium">
                          Coach {instance.batch.coach?.user?.name || "Unassigned"}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 w-full sm:w-auto">
                      {instance.status !== 'CANCELLED' && (
                        <a
                          href={instance.batch.meetLink || "#"}
                          target="_blank"
                          rel="noopener noreferrer"
                          className={`flex-1 sm:flex-none font-bold px-4 py-2 rounded-lg flex items-center justify-center transition-all ${isLive
                              ? "bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm"
                              : "bg-brand-50 hover:bg-brand-100 text-brand-700 border border-brand-200 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white"
                            }`}
                        >
                          Join Class <ArrowRight className="w-4 h-4 ml-2" />
                        </a>
                      )}
                      <Link href="/student/my-classes" className="p-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400 dark:hover:text-white border border-slate-200 dark:border-slate-700 transition-colors">
                        <span className="font-bold flex leading-none mt-[-4px]">...</span>
                      </Link>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>


  );
}
