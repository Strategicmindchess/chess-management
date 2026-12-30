import { ArrowRight, ArrowUp, ArrowDown, BarChart3, CalendarDays, Headphones, Puzzle, Target, Trophy, Crown } from "lucide-react";
import Link from "next/link";
import { formatInTimeZone } from "date-fns-tz";
import { StudentDashboardClasses } from "@/components/student/dashboard-classes";
import { StudentChocolateCard } from "@/components/student/chocolate-card";
import type { LeaderboardRow } from "@/actions/leaderboard/leaderboard-actions";
import { DashboardPuzzleCard } from "@/components/student/dashboard-puzzle-card";
import type { PuzzleView } from "@/lib/puzzles/service";
import type { MyRating } from "@/lib/tournaments/my-rating";
import { shownPoints } from "@/lib/leaderboard-score";
import { EmailLink, HEAD_COACH_EMAIL, SUPPORT_EMAIL } from "@/components/support/contact-emails";

export type AssignmentProgress = {
  total: number;
  score: number;
  percentage: number;
  pendingCount: number;
  halfDoneCount: number;
  completedCount: number;
};

function initialsOf(name: string) {
  return name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase();
}

/** Presentational student dashboard; all data is loaded by src/app/student/page.tsx. */
export function StudentDashboardView({
  progress,
  chocolateStatus,
  leaderboardEntries,
  rating,
  puzzleCard,
}: {
  progress: AssignmentProgress;
  chocolateStatus: Parameters<typeof StudentChocolateCard>[0]["status"] | null;
  leaderboardEntries: LeaderboardRow[];
  /** Their SMC Rapid rating (null when it could not be loaded). */
  rating: MyRating | null;
  puzzleCard: { levels: { key: string; label: string; enabled: boolean }[]; puzzle: PuzzleView | null; enabled: boolean } | null;
}) {
  const ratingDelta = rating?.change ?? 0;
  const topThree = leaderboardEntries.filter((e) => !e.isDisqualified).slice(0, 3);

  const pct = progress.total > 0 ? Math.round(progress.percentage) : 0;
  const completed = progress.completedCount ?? 0;
  const halfDone = progress.halfDoneCount ?? 0;
  const pending = progress.pendingCount ?? 0;

  // Progress ring geometry
  const R = 52;
  const C = 2 * Math.PI * R;

  return (
    <div className="mx-auto max-w-[1280px] space-y-6 pb-10">

      {/* ── Greeting + date/rating ─────────────────────────────── */}
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
        <div className="min-w-0">
          <p className="text-[17px] font-semibold text-[#5c5148] dark:text-slate-400">Welcome back,</p>
          <h1 className="mt-1 text-[30px] font-bold leading-tight tracking-tight text-[#1a1714] dark:text-white sm:text-[40px]">
            Keep Going, Champion!
          </h1>
          <p className="mt-2 text-[15px] text-[#4a4038] dark:text-slate-400 sm:text-[16px]">
            Small steps every day lead to big results.
          </p>
        </div>

        <div className="smc-card flex w-full flex-col gap-4 !rounded-2xl px-5 py-4 sm:w-auto sm:flex-row sm:items-center sm:gap-6">
          <div className="flex items-center gap-4">
            <CalendarDays className="h-8 w-8 shrink-0 text-[#1a1714] dark:text-slate-300" strokeWidth={1.6} />
            <div>
              <p className="text-[17px] font-bold text-[#1a1714] dark:text-white">{formatInTimeZone(new Date(), "Asia/Kolkata", "EEE, d MMM yyyy")}</p>
              <p className="text-[14px] text-[#4a4038] dark:text-slate-400">Plan. Practice. Improve.</p>
            </div>
          </div>
          {rating && (
            <>
              <div className="hidden h-11 w-px bg-[#e3d8c9] sm:block dark:bg-white/10" />
              <Link href="/student/tournaments#ratings" data-testid="rapid-rating" className="flex items-center gap-4 border-t border-[#efe5d7] pt-4 sm:border-0 sm:pt-0 dark:border-white/10">
                <BarChart3 className="h-8 w-8 shrink-0 text-[#a87412]" strokeWidth={2.2} />
                <div>
                  <p className="text-[17px] text-[#1a1714] dark:text-white">
                    SMC Rapid: <span className="font-bold">{rating.rating}</span>
                  </p>
                  {rating.kind === null && <p className="text-[14px] text-[#4a4038]">Play a Rapid to change it</p>}
                  {ratingDelta !== 0 && (
                    <p className={`flex items-center gap-1 text-[15px] font-bold ${ratingDelta > 0 ? "text-[#16a34a]" : "text-[#dc2626]"}`}>
                      {ratingDelta > 0 ? <ArrowUp className="h-4 w-4" /> : <ArrowDown className="h-4 w-4" />}
                      {ratingDelta > 0 ? `+${ratingDelta}` : ratingDelta}
                    </p>
                  )}
                </div>
              </Link>
            </>
          )}
        </div>
      </div>

      {/* ── Practice cards ─────────────────────────────────────── */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:gap-6">
        <a
          href="https://www.chess.com/play/online"
          target="_blank"
          rel="noopener noreferrer"
          className="group relative flex items-center gap-4 overflow-hidden rounded-[22px] bg-gradient-to-r from-[#2a1709] via-[#3a2210] to-[#2a1709] p-5 text-white shadow-[0_12px_28px_-14px_rgba(40,20,5,0.8)] sm:gap-5 sm:p-6"
        >
          {/* faint board texture */}
          <div aria-hidden className="pointer-events-none absolute inset-y-0 right-0 w-1/2 opacity-[0.07] [background-image:repeating-conic-gradient(#e6b35a_0_25%,transparent_0_50%)] [background-size:44px_44px] [mask-image:linear-gradient(to_left,black,transparent)]" />
          <span className="relative flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-[#5a3a24] text-white sm:h-[84px] sm:w-[84px]">
            <svg viewBox="0 0 24 24" className="h-8 w-8 sm:h-10 sm:w-10" fill="currentColor" aria-hidden>
              <path d="M12 2a3 3 0 0 1 1.9 5.32c.98.6 1.6 1.52 1.6 2.68h-2.1l1.1 6.5H9.5l1.1-6.5H8.5c0-1.16.62-2.08 1.6-2.68A3 3 0 0 1 12 2Zm-5 15.5h10l1 2.5H6l1-2.5ZM5 21h14v1.5H5V21Z" />
            </svg>
          </span>
          <div className="relative min-w-0 flex-1">
            <h2 className="text-[22px] font-bold leading-tight !text-white sm:text-[26px]">Play Now</h2>
            <p className="mt-0.5 text-[15px] text-[#f1e6d6] sm:text-[17px]">10+0 Rapid</p>
            <p className="mt-1 flex items-center gap-1.5 text-[15px] font-bold text-white sm:text-[17px]">
              <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#81b64c]" />
              Chess.com
            </p>
          </div>
          <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#f3c669] text-[#1a1714] transition group-hover:translate-x-0.5">
            <ArrowRight className="h-5 w-5" />
          </span>
        </a>

        {puzzleCard ? (
          <DashboardPuzzleCard levels={puzzleCard.levels} initialPuzzle={puzzleCard.puzzle} enabled={puzzleCard.enabled} />
        ) : (
          <Link
            href="/student/puzzles"
            className="smc-card group relative flex items-center gap-4 overflow-hidden !rounded-[22px] p-5 sm:gap-5 sm:p-6"
          >
            <span className="relative flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-[#fbe8c4] text-[#3a2210] sm:h-[84px] sm:w-[84px]">
              <Puzzle className="h-8 w-8 sm:h-10 sm:w-10" fill="currentColor" />
            </span>
            <h2 className="relative min-w-0 flex-1 text-[22px] font-bold leading-tight text-[#1a1714] sm:text-[26px]">Solve Puzzles</h2>
            <span className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#fbd892] text-[#1a1714] transition group-hover:translate-x-0.5">
              <ArrowRight className="h-5 w-5" />
            </span>
          </Link>
        )}
      </div>

      {/* ── Today's class + assignment progress ────────────────── */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:gap-6">
        <StudentDashboardClasses />

        <div className="smc-card flex flex-col !rounded-[22px] p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-3">
              <Target className="h-7 w-7 shrink-0 text-[#1a1714] dark:text-slate-300" strokeWidth={1.8} />
              <h2 className="text-[19px] font-bold text-[#1a1714] dark:text-white sm:text-[23px]">Assignment Progress</h2>
            </div>
            <p className="text-[14px] text-[#1a1714] dark:text-slate-300">
              {progress.score} / {progress.total} Completed
            </p>
          </div>

          <div className="mt-5 flex flex-1 flex-col items-center gap-6 sm:flex-row sm:items-center">
            <div className="relative h-[150px] w-[150px] shrink-0">
              <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90" aria-hidden>
                <circle cx="60" cy="60" r={R} fill="none" stroke="#ebe6df" strokeWidth="9" />
                <circle
                  cx="60" cy="60" r={R} fill="none" stroke="#22c55e" strokeWidth="9" strokeLinecap="round"
                  strokeDasharray={C} strokeDashoffset={C - (C * pct) / 100}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-[30px] font-bold leading-none text-[#1a1714] dark:text-white">{pct}%</span>
                <span className="mt-1 text-[14px] text-[#1a1714] dark:text-slate-300">Completed</span>
              </div>
            </div>

            <div className="w-full min-w-0 flex-1">
              <ul className="rounded-xl bg-[#f8f3ec] px-4 dark:bg-white/5">
                {[
                  { label: "Completed", value: completed, dot: "bg-[#22c55e]" },
                  { label: "In Progress", value: halfDone, dot: "bg-[#f3b23c]" },
                  { label: "Pending", value: pending, dot: "bg-[#a8a29e]" },
                ].map((row, i) => (
                  <li key={row.label} className={`flex items-center gap-3 py-2.5 text-[15px] ${i > 0 ? "border-t border-[#ece4d8] dark:border-white/10" : ""}`}>
                    <span className={`h-3 w-3 shrink-0 rounded-[3px] ${row.dot}`} />
                    <span className="flex-1 text-[#1a1714] dark:text-slate-200">{row.label}</span>
                    <span className="font-bold text-[#1a1714] dark:text-white">{row.value}</span>
                  </li>
                ))}
              </ul>
              <Link href="/student/assignments" className="mt-3 inline-flex items-center gap-2 text-[14px] font-medium text-[#1a1714] hover:text-[#a87412] dark:text-slate-200">
                View All Assignments <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>
        </div>
      </div>

      {/* ── Chocolate + leaderboard ─────────────────────────────── */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2 lg:gap-6">
        {chocolateStatus ? (
          <StudentChocolateCard status={chocolateStatus} />
        ) : (
          <div className="smc-card flex items-center justify-center !rounded-[22px] p-6 text-[15px] text-[#7a6e62]">
            Chocolate Questions are not active this month.
          </div>
        )}

        <div className="smc-card flex flex-col !rounded-[22px] p-5 sm:p-6">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Trophy className="h-7 w-7 shrink-0 text-[#1a1714] dark:text-slate-300" strokeWidth={1.8} />
              <h2 className="text-[19px] font-bold text-[#1a1714] dark:text-white sm:text-[23px]">Student Leaderboard</h2>
            </div>
            <Link href="/student/leaderboard" className="flex shrink-0 items-center gap-1.5 text-[14px] font-medium text-[#1a1714] hover:text-[#a87412] dark:text-slate-200">
              View All <ArrowRight className="h-4 w-4" />
            </Link>
          </div>

          {topThree.length === 0 ? (
            <p className="mt-6 flex flex-1 items-center justify-center rounded-xl bg-[#f8f3ec] py-8 text-[15px] text-[#7a6e62] dark:bg-white/5">
              Leaderboard will appear once this month&apos;s scores are in.
            </p>
          ) : (
            // Podium order: 2nd, 1st, 3rd
            <div className="mt-6 grid grid-cols-3 items-end gap-2 sm:gap-4">
              {[topThree[1], topThree[0], topThree[2]].map((s, i) => {
                if (!s) return <div key={`empty-${i}`} />;
                const place = s === topThree[0] ? 1 : s === topThree[1] ? 2 : 3;
                const isFirst = place === 1;
                return (
                  <div
                    key={s.studentProfileId}
                    className={`flex min-w-0 flex-col items-center rounded-2xl px-2 pb-3 pt-4 text-center ${
                      isFirst ? "bg-[#fbe8c4] dark:bg-brand-500/15" : "bg-[#f4efe8] dark:bg-white/5"
                    }`}
                  >
                    {isFirst && <Crown className="mb-1 h-5 w-5 text-[#e0a43a]" fill="currentColor" />}
                    <div className="relative">
                      {s.profilePictureUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={s.profilePictureUrl} alt="" className={`rounded-full object-cover ${isFirst ? "h-16 w-16 ring-[3px] ring-[#e0a43a]" : "h-14 w-14 ring-2 ring-white"}`} />
                      ) : (
                        <span className={`flex items-center justify-center rounded-full bg-[#5a3a24] font-semibold text-white ${isFirst ? "h-16 w-16 text-lg ring-[3px] ring-[#e0a43a]" : "h-14 w-14 ring-2 ring-white"}`}>
                          {initialsOf(s.studentName)}
                        </span>
                      )}
                      <span className={`absolute -bottom-2 left-1/2 flex h-6 w-6 -translate-x-1/2 items-center justify-center rounded-full text-[12px] font-bold text-white ring-2 ring-white ${
                        place === 1 ? "bg-[#d9982b]" : place === 2 ? "bg-[#8d8a86]" : "bg-[#b87333]"
                      }`}>
                        {place}
                      </span>
                    </div>
                    <p className="mt-4 line-clamp-2 w-full break-words text-[13px] font-semibold leading-tight text-[#1a1714] dark:text-white sm:text-[15px]">{s.studentName}</p>
                    <p className="text-[13px] text-[#1a1714] dark:text-slate-300 sm:text-[14px]">{shownPoints(s.totalScore)} pts</p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* ── Contact support ─────────────────────────────────────── */}
      <div className="smc-card flex flex-col gap-4 !rounded-[22px] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6" data-testid="contact-support">
        <div className="flex items-center gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#fbe8c4] text-[#3a2210]">
            <Headphones className="h-6 w-6" />
          </span>
          <div>
            <h2 className="text-[19px] font-bold text-[#1a1714] sm:text-[21px]">Contact Support</h2>
            <p className="text-[14px] text-[#4a4038]">Questions about chess or the website? Write to us.</p>
          </div>
        </div>
        <div className="flex flex-col gap-2.5 text-[15px]">
          <span><span className="text-[#4a4038]">Head coach: </span><EmailLink email={HEAD_COACH_EMAIL} /></span>
          <span><span className="text-[#4a4038]">Support: </span><EmailLink email={SUPPORT_EMAIL} /></span>
        </div>
      </div>
    </div>
  );
}
