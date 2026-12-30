import { Check, Flame } from "lucide-react";
import { shownPoints } from "@/lib/leaderboard-score";
import type { MyStreak } from "@/lib/streak";

/** The student's daily puzzle streak: days in a row, today's 5 puzzles and what it earns on the leaderboard. */
export function StreakCard({ streak }: { streak: MyStreak }) {
  const done = Math.min(streak.today, streak.goal);
  const left = streak.goal - done;
  return (
    <div className="smc-card p-5" data-testid="streak-card" data-days={streak.days} data-today={streak.today}>
      <div className="flex items-center gap-3">
        <span className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${streak.days > 0 ? "bg-[#fbe8c4] text-[#c2570c]" : "bg-[#f3ece2] text-[#9a8f84]"}`}>
          <Flame className="h-6 w-6" fill="currentColor" />
        </span>
        <div className="min-w-0">
          <p className="text-[19px] font-bold leading-tight text-[#1a1714]">{streak.days}-day streak</p>
          <p className="text-[13px] text-[#4a4038]">
            {left > 0 ? `Solve ${left} more ${left === 1 ? "puzzle" : "puzzles"} today to ${streak.days > 0 ? "keep it" : "start one"}` : "Today is done. Come back tomorrow!"}
          </p>
        </div>
      </div>
      <div className="mt-3 flex gap-1.5" role="img" aria-label={`${done} of ${streak.goal} puzzles solved today`}>
        {Array.from({ length: streak.goal }, (_, i) => (
          <span key={i} className={`flex h-7 flex-1 items-center justify-center rounded-lg ${i < done ? "bg-[#e0a43a] text-white" : "bg-[#efe5d7]"}`}>{i < done && <Check className="h-4 w-4" strokeWidth={3} />}</span>
        ))}
      </div>
      <p className="mt-3 text-[13px] text-[#4a4038]">
        {streak.points > 0 && <b className="text-[#1a1714]">+{shownPoints(streak.points)} leaderboard points now. </b>}
        {streak.next ? `Reach ${streak.next.days} days in a row for +${shownPoints(streak.next.points)}.` : "You have the highest streak bonus!"}
      </p>
    </div>
  );
}
