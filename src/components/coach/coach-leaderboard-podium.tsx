import Link from "next/link";
import { ArrowRight, Crown, Trophy } from "lucide-react";

export type PodiumCoach = { rank: number; name: string; totalScore: number };

function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .map((n) => n[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

/** Top-3 coaches this month as a podium (2nd, 1st, 3rd), like the student leaderboard. */
export function CoachLeaderboardPodium({ coaches }: { coaches: PodiumCoach[] }) {
  const byRank = (r: number) => coaches.find((c) => c.rank === r);
  const order = [byRank(2), byRank(1), byRank(3)];

  return (
    <div className="smc-card flex h-full flex-col p-5 sm:p-6">
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Trophy className="h-7 w-7 shrink-0 text-[#c8892a]" strokeWidth={1.7} />
          <h2 className="smc-serif text-[22px] font-bold sm:text-[26px]">Coach Leaderboard</h2>
        </div>
        <span className="smc-control shrink-0 rounded-full px-4 py-1.5 text-[13px] font-semibold text-[#1a1714]">This Month</span>
      </div>

      {coaches.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-dashed border-[#e7dac6] bg-[#fbf6ee] py-10 text-center">
          <Trophy className="mb-2 h-9 w-9 text-[#c9b597]" />
          <p className="font-medium text-[#7a6e62]">Scores for this month aren&apos;t out yet.</p>
        </div>
      ) : (
        <div className="grid flex-1 grid-cols-3 items-end gap-2 sm:gap-3">
          {order.map((c, i) => {
            if (!c) return <div key={i} />;
            const first = c.rank === 1;
            return (
              <div
                key={c.rank}
                className={`relative flex flex-col items-center rounded-2xl px-1.5 pb-4 text-center sm:px-3 ${
                  first ? "bg-[#fbe8c4] pt-4" : "bg-[#f3ece2] pt-3"
                }`}
              >
                {first && <Crown className="mb-1 h-6 w-6 fill-[#e0a43a] text-[#c8892a]" />}
                <div className="relative">
                  <span
                    className={`flex items-center justify-center rounded-full font-bold ring-4 ${
                      first
                        ? "h-16 w-16 bg-[#3a2210] text-lg text-[#f3c669] ring-[#e0a43a]"
                        : "h-14 w-14 bg-[#5a3a24] text-base text-[#fff8ed] ring-white"
                    }`}
                  >
                    {initials(c.name)}
                  </span>
                  <span
                    className={`absolute -bottom-2 left-1/2 flex h-6 w-6 -translate-x-1/2 items-center justify-center rounded-full text-xs font-bold text-white ${
                      first ? "bg-[#c8892a]" : c.rank === 2 ? "bg-[#8d8378]" : "bg-[#b5703a]"
                    }`}
                  >
                    {c.rank}
                  </span>
                </div>
                <p className="mt-4 line-clamp-2 break-words text-[14px] font-bold leading-tight text-[#1a1714] sm:text-[16px]">{c.name}</p>
                <p className="mt-1 text-[13px] font-medium text-[#4a4038] sm:text-[15px]">{c.totalScore.toLocaleString("en-IN")} pts</p>
              </div>
            );
          })}
        </div>
      )}

      <Link
        href="/teacher/coach-leaderboard"
        className="mt-5 flex items-center justify-center gap-2 text-[15px] font-semibold text-[#1a1714] hover:text-[#a87412]"
      >
        View Full Leaderboard <ArrowRight className="h-4 w-4" />
      </Link>
    </div>
  );
}
