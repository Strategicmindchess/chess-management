import Link from "next/link";
import { ArrowDown, ArrowRight, ArrowUp, BarChart3, CalendarDays, GraduationCap, Presentation, Puzzle, Trophy, Zap } from "lucide-react";
import { DashboardPuzzleCard } from "@/components/student/dashboard-puzzle-card";
import type { DashboardPuzzle } from "@/lib/puzzles/dashboard";
import type { MyRating } from "@/lib/tournaments/my-rating";

type NextTournament = { id: string; startsAt: string; timeControl: string; live: boolean } | null;
/** The next Rapid and Blitz SMC tournaments (null when none is scheduled). */
export type NextTournaments = { rapid: NextTournament; blitz: NextTournament };

interface Props {
  firstName: string;
  tournaments: NextTournaments;
  /** null when it could not be loaded */
  rating: MyRating | null;
  puzzleCard: DashboardPuzzle | null;
}

const RATINGS = "/student/tournaments#ratings";

const whenIST = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });

/** Today in India, e.g. "Mon, 28 Dec 2026" (the server itself runs on UTC). */
function todayIST() {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })
      .formatToParts(new Date())
      .map((x) => [x.type, x.value]),
  );
  return `${p.weekday}, ${p.day} ${p.month} ${p.year}`;
}

/** Soft gold ribbons in the corner of a card. */
function GoldSweep({ className }: { className: string }) {
  return (
    <svg aria-hidden viewBox="0 0 200 70" preserveAspectRatio="none" className={`pointer-events-none absolute bottom-0 right-0 h-2/5 w-1/2 ${className}`} fill="currentColor">
      <path d="M0 70C70 66 120 40 200 6v14C130 48 80 68 30 70z" opacity=".4" />
      <path d="M40 70c60-6 110-20 160-40v40z" opacity=".2" />
    </svg>
  );
}

/**
 * Dashboard of members: signed-up users who are not yet enrolled in any batch.
 * Book a demo or masterclass, solve puzzles and play the SMC tournaments.
 * (Refer & Earn is the gift button in the header, and in the menu.)
 */
export function MemberDashboard({ firstName, tournaments, rating, puzzleCard }: Props) {
  const up = (rating?.change ?? 0) > 0;
  const Arrow = up ? ArrowUp : ArrowDown;

  return (
    <div className="-mx-1.5 max-w-[1180px] space-y-4 pb-24 sm:mx-auto sm:space-y-5" data-testid="member-dashboard">
      {/* ── Greeting + date and rating ─────────────────────────── */}
      <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 px-1">
          <h1 className="smc-serif break-words text-[30px] font-bold leading-tight tracking-tight text-[#2a1a10] sm:text-[40px]">
            Hi, <span className="text-[#b9801f]">{firstName}!</span> 👋
          </h1>
          <p className="mt-1 text-[14px] text-[#2f261f] sm:text-[16px]">Start, learn, practice and compete — all on SMC.</p>
        </div>

        <div className="smc-card flex items-center !rounded-[18px] px-3 py-3 sm:px-5 lg:shrink-0">
          <div className="flex min-w-0 flex-1 items-center gap-2 pr-2 sm:gap-4 sm:pr-0">
            <CalendarDays className="h-7 w-7 shrink-0 text-[#1a1714] sm:h-9 sm:w-9" strokeWidth={1.7} />
            <div className="min-w-0">
              <p className="text-[13px] font-bold leading-tight tracking-tight text-[#1a1714] min-[400px]:whitespace-nowrap sm:text-[17px]">{todayIST()}</p>
              <p className="mt-0.5 text-[10.5px] leading-tight tracking-tight text-[#4a4038] sm:text-[14px]">Plan. Practice. Improve.</p>
            </div>
          </div>
          {rating && (
            <Link href={RATINGS} className="group flex shrink-0 items-center gap-2 border-l border-[#efe5d7] pl-2.5 sm:ml-6 sm:gap-3 sm:pl-6" data-testid="member-rating">
              <span className="hidden h-9 w-9 items-center justify-center rounded-full bg-[#fdf0d8] text-[#c08a1e] min-[390px]:flex sm:h-10 sm:w-10">
                <BarChart3 className="h-5 w-5" strokeWidth={2.2} />
              </span>
              <span>
                <span className="block whitespace-nowrap text-[11.5px] font-semibold leading-tight text-[#1a1714] sm:text-[14px]">
                  Your {rating.kind === "RAPID" ? "Rapid" : rating.kind === "BLITZ" ? "Blitz" : "SMC"} Rating
                </span>
                <span className="mt-0.5 flex items-center gap-2 leading-none">
                  <span className="text-[19px] font-bold tracking-tight text-[#1a1714] sm:text-[22px]">{rating.rating}</span>
                  {rating.kind === null ? (
                    <span className="rounded-full bg-[#fdf0d8] px-1.5 py-0.5 text-[10px] font-bold text-[#8a5f12]">New</span>
                  ) : (
                    rating.change !== 0 && (
                      <span className={`flex items-center text-[12px] font-semibold ${up ? "text-[#15a02f]" : "text-[#c0392b]"}`} title="Change in your last tournament">
                        <Arrow className="h-3.5 w-3.5" strokeWidth={2.6} />
                        {up ? "+" : "−"}
                        {Math.abs(rating.change)}
                      </span>
                    )
                  )}
                </span>
              </span>
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#321809] text-white transition group-hover:translate-x-0.5 sm:h-8 sm:w-8">
                <ArrowRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </span>
            </Link>
          )}
        </div>
      </div>

      {/* ── Book a class ───────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-5">
        {[
          { href: "/student/demo-class", icon: Presentation, name: "Demo Class", text: "Meet a coach, know our teaching, and find your level.", dark: true },
          { href: "/student/masterclass", icon: GraduationCap, name: "Masterclass", text: "Learn a focused topic with an expert coach.", dark: false },
        ].map(({ href, icon: Icon, name, text, dark }) => (
          <Link
            key={href}
            href={href}
            className={`group relative flex flex-col overflow-hidden rounded-[18px] p-3 shadow-[0_8px_20px_-12px_rgba(90,55,20,0.5)] transition hover:-translate-y-0.5 sm:p-6 ${
              dark ? "bg-gradient-to-br from-[#3a1e0d] to-[#2a1408]" : "border border-[#f3e4c6] bg-gradient-to-br from-[#fdf3df] to-[#fbe9c8]"
            }`}
          >
            <GoldSweep className={dark ? "text-[#c98a2b]" : "text-[#f6d58f]"} />
            <span className="relative flex items-center gap-1.5 sm:gap-4">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full sm:h-14 sm:w-14 ${dark ? "bg-[#6b3a1f] text-white" : "bg-[#fbdf9f] text-[#2a1a10]"}`}>
                <Icon className="h-5 w-5 sm:h-7 sm:w-7" strokeWidth={1.9} />
              </span>
              <span className={`min-w-0 flex-1 whitespace-nowrap text-[14px] font-bold leading-[1.25] tracking-tight sm:text-[22px] ${dark ? "text-white" : "text-[#1f130b]"}`}>
                Book
                <br />
                {name}
              </span>
              <span
                className={`hidden h-6 w-6 shrink-0 items-center justify-center self-center rounded-full transition group-hover:translate-x-0.5 min-[390px]:flex sm:h-10 sm:w-10 ${
                  dark ? "bg-[#f8d47c] text-[#2a1a10]" : "bg-[#321809] text-white"
                }`}
              >
                <ArrowRight className="h-3.5 w-3.5 sm:h-5 sm:w-5" />
              </span>
            </span>
            <span className={`relative mt-2.5 text-[12.5px] leading-snug sm:mt-4 sm:text-[15px] ${dark ? "text-[#f3e3cf]" : "text-[#3a2c20]"}`}>{text}</span>
          </Link>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-2">
        {/* ── Puzzles ──────────────────────────────────────────── */}
        {puzzleCard ? (
          <DashboardPuzzleCard
            levels={puzzleCard.levels}
            initialPuzzle={puzzleCard.puzzle}
            enabled={puzzleCard.enabled}
            subtitle="Sharpen your tactics and calculation skills."
          />
        ) : (
          <Link href="/student/puzzles" className="smc-card flex items-center gap-4 !rounded-[22px] p-5">
            <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#fbe8c4] text-[#3a2210]">
              <Puzzle className="h-6 w-6" fill="currentColor" />
            </span>
            <span className="smc-serif flex-1 text-[21px] font-bold text-[#1a1714]">Solve Puzzles</span>
            <ArrowRight className="h-5 w-5" />
          </Link>
        )}

        {/* ── SMC tournaments: open to everyone, members too ───── */}
        <div className="flex flex-col justify-center gap-2.5 rounded-[18px] bg-gradient-to-br from-[#3a1e0d] to-[#2a1408] p-3 text-white shadow-md sm:gap-4 sm:p-6" data-testid="member-tournaments">
          <div className="flex items-center gap-2.5 sm:gap-4">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#cf930f] sm:h-14 sm:w-14">
              <Trophy className="h-5 w-5 sm:h-7 sm:w-7" />
            </span>
            <p role="heading" aria-level={2} className="text-[16px] font-bold leading-tight tracking-tight sm:text-[22px]">
              SMC Weekly
              <br />
              Tournaments
            </p>
            <p className="min-w-0 flex-1 border-l border-white/20 pl-2.5 text-[11.5px] leading-snug text-[#f1dfbd] sm:pl-4 sm:text-[14px]">Play every week on the SMC board.</p>
            <span className="hidden shrink-0 rounded-full bg-[#f8d47c] px-2 py-1 text-[11px] font-bold text-[#2a1a10] min-[390px]:inline sm:px-3 sm:text-[13px]">🔥 Weekly</span>
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            {[
              { name: "Rapid", tc: "8+0", day: "Tuesdays, 9:00 pm", t: tournaments.rapid },
              { name: "Blitz", tc: "3+1", day: "Wednesdays, 9:00 pm", t: tournaments.blitz },
            ].map((b) => (
              <Link
                key={b.name}
                href={b.t ? `/student/tournaments/${b.t.id}` : "/student/tournaments"}
                className="flex min-w-0 items-center gap-1.5 rounded-[12px] bg-[#f8d47c] px-2 py-2 text-[#2a1a10] transition hover:bg-[#fbdf98] sm:gap-2 sm:px-4 sm:py-3"
              >
                <Zap className="hidden h-4 w-4 shrink-0 text-[#4a2a10] min-[390px]:block sm:h-5 sm:w-5" fill="currentColor" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[13.5px] font-bold leading-tight sm:text-[16px]">
                    {b.name} {b.t?.timeControl ?? b.tc}
                  </span>
                  <span className="mt-0.5 block whitespace-nowrap text-[11px] leading-tight tracking-tight text-[#4a2e18] sm:text-[13px]">{b.t ? (b.t.live ? "Live now" : whenIST(b.t.startsAt)) : b.day}</span>
                </span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
              </Link>
            ))}
          </div>
          <Link
            href="/student/tournaments"
            className="mx-1.5 flex items-center justify-center gap-2 rounded-[12px] border border-[#c8952e] py-1.5 text-[14px] font-semibold text-[#f8d47c] transition hover:bg-white/10 sm:mx-0 sm:py-2.5 sm:text-[15px]"
          >
            All Tournaments <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>

      <Link
        href={RATINGS}
        className="flex items-center justify-center gap-3 rounded-[16px] border border-[#d9a441] bg-[#fef3dc] py-2 text-[16px] font-bold text-[#1f130b] transition hover:bg-[#fdebc6] sm:py-3 sm:text-[18px]"
      >
        <BarChart3 className="h-5 w-5 text-[#c08a1e]" strokeWidth={2.2} /> SMC Ratings <ArrowRight className="h-5 w-5" />
      </Link>
    </div>
  );
}
