import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, BarChart3, CalendarDays, CheckCircle2, Clock, Headphones, Info, Layers, Puzzle as PuzzleIcon, ShieldCheck, Swords, Users } from "lucide-react";
import { DashboardNotifyDialog } from "@/components/coach/dashboard-notify-dialog";
import { CoachLeaderboardPodium, type PodiumCoach } from "@/components/coach/coach-leaderboard-podium";
import { StudentFeedbackCard } from "@/components/coach/student-feedback-card";
import { EmailLink, SUPPORT_EMAIL } from "@/components/support/contact-emails";
import { DashboardPuzzleCard } from "@/components/student/dashboard-puzzle-card";
import type { DashboardPuzzle } from "@/lib/puzzles/dashboard";

export type CoachDashboardProps = {
  greeting: string;
  firstName: string;
  dateLabel: string;
  summary: { totalStudents: number; completedAll: number; missing: number };
  podium: PodiumCoach[];
  /** Class quality on a 0–5 scale, or null when not calculated yet. */
  quality: number | null;
  penaltyCount: number;
  penaltyTotal: number;
  formattedClasses: any[];
  /** The "Today's Classes" card (server component that loads its own data). */
  classesSlot: ReactNode;
  /** The coach's next puzzle (null if it could not be loaded: the card then just links to Puzzles). */
  puzzleCard: DashboardPuzzle | null;
};

export function CoachDashboardView({
  greeting, firstName, dateLabel, summary, podium, quality, penaltyCount, penaltyTotal, formattedClasses, classesSlot, puzzleCard,
}: CoachDashboardProps) {
  const total = summary.totalStudents || 0;
  const pct = total > 0 ? Math.round((summary.completedAll / total) * 100) : 0;
  const R = 52;
  const C = 2 * Math.PI * R;

  return (
    <div className="space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-col gap-5 md:flex-row md:items-start md:justify-between">
        <div className="min-w-0">
          <div className="flex items-center gap-4">
            <p className="text-[13px] font-semibold uppercase tracking-[0.12em] text-[#7a5a3a] sm:text-[15px]">Coach Dashboard</p>
            <span className="h-px w-16 bg-[#e0a43a]" />
          </div>
          <h1 className="smc-serif mt-2 text-[32px] font-bold leading-tight sm:text-[46px]">
            {greeting}, <span className="text-[#c8892a]">{firstName}!</span>
          </h1>
        </div>
        <div className="smc-card flex shrink-0 items-center gap-4 !rounded-2xl px-5 py-4">
          <CalendarDays className="h-8 w-8 text-[#1a1714]" strokeWidth={1.5} />
          <div>
            <p className="text-[18px] font-bold text-[#1a1714] sm:text-[20px]">{dateLabel}</p>
            <p className="text-[13px] text-[#4a4038] sm:text-[14px]">Plan. Teach. Inspire. Repeat.</p>
          </div>
        </div>
      </div>

      {/* Today's classes + coach leaderboard */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {classesSlot}
        <CoachLeaderboardPodium coaches={podium} />
      </div>

      {/* Analytics row */}
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-[1.4fr_1fr_1fr]">
        {/* Student assignment analytics */}
        <div className="smc-card p-5 sm:p-6 md:col-span-2 xl:col-span-1">
          <div className="mb-4 flex items-center gap-3">
            <Layers className="h-7 w-7 shrink-0 text-[#1a1714]" strokeWidth={1.6} />
            <h2 className="text-[19px] font-bold sm:text-[21px]">Student Assignment Analytics</h2>
          </div>
          <div className="flex flex-col items-center gap-5 sm:flex-row">
            <div className="relative h-[124px] w-[124px] shrink-0">
              <svg viewBox="0 0 124 124" className="h-full w-full -rotate-90">
                <circle cx="62" cy="62" r={R} fill="none" stroke="#f6d9d2" strokeWidth="12" />
                <circle
                  cx="62" cy="62" r={R} fill="none" stroke="#22a447" strokeWidth="12" strokeLinecap="round"
                  strokeDasharray={C} strokeDashoffset={C - (C * pct) / 100}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-[26px] font-bold text-[#1a1714]">{pct}%</span>
                <span className="text-[12px] text-[#4a4038]">Completed</span>
              </div>
            </div>
            <div className="w-full flex-1 space-y-2.5 sm:border-l sm:border-[#ece2d4] sm:pl-5">
              {[
                { icon: <Users className="h-4 w-4 text-[#4a4038]" />, label: "Total Students", value: total },
                { icon: <span className="h-3.5 w-3.5 rounded-sm bg-[#22a447]" />, label: "Assignments Completed", value: summary.completedAll },
                { icon: <span className="h-3.5 w-3.5 rounded-sm bg-[#f19a8e]" />, label: "Assignments Missing", value: summary.missing },
              ].map((r) => (
                <div key={r.label} className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2.5 text-[14px] font-medium text-[#1a1714]">
                    {r.icon} {r.label}
                  </span>
                  <span className="text-[17px] font-bold text-[#1a1714]">{r.value}</span>
                </div>
              ))}
              <Link href="/teacher/assignment-report" className="!mt-4 flex items-center justify-end gap-1.5 text-[14px] font-semibold text-[#a87412] hover:text-[#7a581f]">
                View Detailed Analytics <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>

        {/* Class quality score */}
        <Link href="/teacher/coach-leaderboard" className="smc-card group flex flex-col p-5 transition hover:-translate-y-0.5 sm:p-6">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#e3f4e1]">
              <BarChart3 className="h-6 w-6 text-[#1d7a35]" />
            </span>
            <h2 className="flex items-center gap-1.5 text-[18px] font-bold sm:text-[20px]">
              Class Quality Score
              <span title="Average class rating from student feedback this month">
                <Info className="h-4 w-4 text-[#a87412]" />
              </span>
            </h2>
          </div>
          <p className="mt-5 text-[#1a1714]">
            <span className="text-[40px] font-bold leading-none">{quality !== null ? quality.toFixed(1) : "--"}</span>
            <span className="text-[20px] font-semibold"> / 5</span>
          </p>
          <div className="mt-4 h-3 w-full overflow-hidden rounded-full bg-[#ece2d4]">
            <div className="h-full rounded-full bg-[#22a447]" style={{ width: `${quality !== null ? (quality / 5) * 100 : 0}%` }} />
          </div>
          {quality === null && <p className="mt-2 text-[13px] text-[#7a6e62]">Shows once this month&apos;s scores are calculated.</p>}
        </Link>

        {/* Compliance & penalties */}
        <Link href="/teacher/policy" className="smc-card group flex flex-col p-5 transition hover:-translate-y-0.5 sm:p-6">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#fbe8c4]">
              <ShieldCheck className="h-6 w-6 text-[#a87412]" />
            </span>
            <h2 className="text-[18px] font-bold leading-tight sm:text-[20px]">Compliance &amp; Penalties</h2>
          </div>
          <p className="mt-5 text-[40px] font-bold leading-none text-[#1a1714]">{penaltyCount}</p>
          <p className="mt-2 text-[14px] text-[#4a4038]">
            {penaltyCount === 0 ? "No penalties this month" : `Penalties this month · ₹${penaltyTotal.toLocaleString("en-IN")}`}
          </p>
          <span className="mt-auto flex items-center gap-1.5 pt-3 text-[14px] font-semibold text-[#a87412]">
            View Policy <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" />
          </span>
        </Link>
      </div>

      {/* Class structure + support */}
      <div className="flex flex-col gap-4 sm:flex-row">
        <Link href="/teacher/guide" className="smc-card group flex flex-1 items-center justify-between gap-4 !rounded-2xl px-6 py-5">
          <span className="flex items-center gap-4">
            <Layers className="h-8 w-8 text-[#1a1714]" strokeWidth={1.5} />
            <span className="smc-serif text-[22px] font-bold text-[#1a1714] sm:text-[26px]">Class Structure</span>
          </span>
          <ArrowRight className="h-6 w-6 text-[#1a1714] transition group-hover:translate-x-1" />
        </Link>
        <div className="flex flex-col items-center justify-center rounded-2xl border-2 border-[#1a1714]/70 bg-white px-6 py-3 text-[16px] font-bold text-[#1a1714]" data-testid="contact-support">
          <Link href="/teacher/tickets" className="flex items-center gap-3 underline-offset-2 hover:underline">
            <Headphones className="h-6 w-6" /> Contact Support
          </Link>
          <EmailLink email={SUPPORT_EMAIL} className="mt-1 text-[14px]" />
        </div>
      </div>

      {/* Puzzles and tournaments */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        {puzzleCard ? (
          <DashboardPuzzleCard levels={puzzleCard.levels} initialPuzzle={puzzleCard.puzzle} enabled={puzzleCard.enabled} base="/teacher" />
        ) : (
          <Link href="/teacher/puzzles" className="smc-card group flex items-center gap-4 !rounded-[22px] p-5" data-testid="coach-puzzles-link">
            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#fbe8c4] text-[#3a2210]">
              <PuzzleIcon className="h-7 w-7" fill="currentColor" />
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="smc-serif text-[22px] font-bold leading-tight">Solve Puzzles</h3>
              <p className="text-[14px] text-[#4a4038]">Train tactics and climb the puzzle leaderboard</p>
            </div>
            <ArrowRight className="h-5 w-5 shrink-0 text-[#a87412]" />
          </Link>
        )}
        <Link href="/teacher/tournaments" className="smc-card group flex items-center gap-4 !rounded-[22px] p-5 transition hover:-translate-y-0.5">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-[#2a1d14] text-[#f3d27a]">
            <Swords className="h-7 w-7" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="smc-serif text-[22px] font-bold leading-tight">Tournaments</h3>
            <p className="text-[14px] text-[#4a4038]">Rapid every Tuesday and Blitz every Wednesday, 9:00 PM. Join and play on the SMC board.</p>
          </div>
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#fbd892] text-[#1a1714] transition group-hover:translate-x-0.5">
            <ArrowRight className="h-5 w-5" />
          </span>
        </Link>
      </div>

      {/* Quick actions */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <DashboardNotifyDialog classes={formattedClasses} />
        <StudentFeedbackCard />
        {[
          { href: "/teacher/attendance", icon: CheckCircle2, title: "Take Attendance", text: "Mark today's class attendance" },
          { href: "/teacher/availability", icon: Clock, title: "Mark Availability", text: "Set your free slots for upcoming classes" },
          { href: "/teacher/chocolate", icon: null, title: "Chocolate Points", text: "Award +5 / −2 marks for class answers" },
        ].map((a) => (
          <Link key={a.href} href={a.href} className="smc-card group flex flex-col justify-between !rounded-2xl p-5 transition hover:-translate-y-0.5">
            <div>
              <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[#fbe8c4] text-[#a87412]">
                {a.icon ? <a.icon className="h-5 w-5" /> : <span className="text-xl">🍫</span>}
              </span>
              <h3 className="text-[17px] font-bold">{a.title}</h3>
              <p className="mt-1 text-[14px] text-[#4a4038]">{a.text}</p>
            </div>
            <span className="mt-4 flex h-9 w-9 items-center justify-center self-end rounded-full bg-[#fbe8c4] text-[#a87412] transition group-hover:bg-[#e0a43a] group-hover:text-white">
              <ArrowRight className="h-4 w-4" />
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
