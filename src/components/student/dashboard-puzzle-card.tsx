"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Chess } from "chess.js";
import { ArrowRight, BarChart3, ChevronDown, Loader2, Play, Puzzle } from "lucide-react";
import { PuzzleBoard, type PuzzleBoardHandle } from "@/components/puzzles/puzzle-board";
import { startPuzzleAction } from "@/actions/puzzle-actions";
import type { PuzzleView } from "@/lib/puzzles/service";

type LevelOption = { key: string; label: string; enabled: boolean };

/** Position the student is about to solve: the start FEN plus the moves already shown. */
function previewFen(p: PuzzleView) {
  const c = new Chess(p.fen);
  for (const m of p.playedMoves) {
    try {
      c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
    } catch {
      break;
    }
  }
  return c.fen();
}

/**
 * Dashboard "Solve Puzzles" card: shows the student's next SMC puzzle on a
 * small board, lets them pick the level, and Start opens it on the Puzzles page.
 */
export function DashboardPuzzleCard({
  levels,
  initialPuzzle,
  enabled,
  base = "/student",
  subtitle,
}: {
  levels: LevelOption[];
  initialPuzzle: PuzzleView | null;
  enabled: boolean;
  /** Portal the card links into: students or coaches. */
  base?: "/student" | "/teacher";
  /** A line under the title (member dashboard). */
  subtitle?: string;
}) {
  const router = useRouter();
  const board = useRef<PuzzleBoardHandle>(null);
  const [puzzle, setPuzzle] = useState(initialPuzzle);
  const [level, setLevel] = useState(initialPuzzle?.level ?? levels.find((l) => l.enabled)?.key ?? "EASY");
  const [note, setNote] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (!puzzle) return;
    board.current?.set({
      fen: previewFen(puzzle),
      orientation: puzzle.playerColor,
      turnColor: puzzle.playerColor,
      dests: new Map(),
    });
  }, [puzzle]);

  const changeLevel = (key: string) => {
    setNote(null);
    if (puzzle && puzzle.movesPlayed > 0 && key !== puzzle.level) {
      // Switching now would count the half-solved puzzle as a miss.
      setNote("Finish your current puzzle first — press Start.");
      return;
    }
    setLevel(key);
    startTransition(async () => {
      const res = await startPuzzleAction(key);
      if (res.ok) setPuzzle(res.data);
      else setNote(res.error);
    });
  };

  const open = () => router.push(`${base}/puzzles`);

  return (
    <div className="smc-card group relative flex items-center gap-3 overflow-hidden !rounded-[22px] p-4 sm:gap-5 sm:p-5">
      <div className="flex min-w-0 flex-1 flex-col">
        <div className={`flex gap-3 ${subtitle ? "items-start" : "items-center"}`}>
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#fbe8c4] text-[#3a2210] sm:h-14 sm:w-14">
            <Puzzle className="h-6 w-6 sm:h-7 sm:w-7" fill="currentColor" />
          </span>
          {subtitle ? (
            <div className="min-w-0">
              <h2 className="smc-serif text-[20px] font-bold leading-tight text-[#1a1714] sm:text-[24px]">Solve Puzzles</h2>
              <p className="mt-1 text-[12.5px] leading-snug text-[#4a4038] sm:text-[14px]">{subtitle}</p>
            </div>
          ) : (
            <h2 className="smc-serif min-w-0 sm:max-lg:whitespace-nowrap 2xl:whitespace-nowrap text-[21px] font-bold leading-tight text-[#1a1714] sm:text-[24px] lg:max-xl:text-[21px] 2xl:text-[26px]">Solve Puzzles</h2>
          )}
        </div>

        {enabled ? (
          <div className="mt-3 flex flex-col items-start gap-2.5 sm:pl-[68px] lg:max-xl:pl-0">
            {puzzle && (
              <span className="inline-flex items-center gap-2 rounded-full bg-[#f8f1e6] px-3 py-1.5 text-[14px] font-semibold text-[#1a1714]">
                <BarChart3 className="h-4 w-4 text-[#a87412]" /> Rating: {puzzle.rating}
              </span>
            )}
            <label className="relative">
              <span className="sr-only">Puzzle level</span>
              <select
                value={level}
                disabled={pending}
                onChange={(e) => changeLevel(e.target.value)}
                className="h-10 appearance-none rounded-full border border-[#efe5d7] bg-[#fffcf8] pl-4 pr-9 text-[14px] font-semibold text-[#1a1714] outline-none transition hover:border-[#e0a43a]/60 disabled:opacity-60"
              >
                {levels.map((l) => (
                  <option key={l.key} value={l.key} disabled={!l.enabled}>
                    {l.label}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#4a4038]" />
            </label>
            {/* A link, so it also works while the page is still loading. */}
            <Link
              href={`${base}/puzzles`}
              className="inline-flex h-10 items-center gap-2 rounded-full bg-[#3a2210] px-6 text-[15px] font-bold text-white shadow-[0_6px_14px_-6px_rgba(40,20,5,0.7)] transition hover:bg-[#4a2c15]"
            >
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" fill="currentColor" />} Start
            </Link>
            {note && <p className="text-[13px] font-medium text-[#a1281b]">{note}</p>}
          </div>
        ) : (
          <p className="mt-3 text-[14px] text-[#7a6e62] sm:pl-[68px]">Puzzles are paused right now.</p>
        )}
      </div>

      {enabled && puzzle && (
        <button
          type="button"
          onClick={open}
          aria-label="Open this puzzle"
          className={`w-[128px] shrink-0 transition sm:w-[170px] lg:max-xl:w-[128px] xl:w-[190px] 2xl:w-[210px] ${pending ? "opacity-60" : ""}`}
        >
          <PuzzleBoard ref={board} viewOnly className="pointer-events-none shadow-[0_8px_20px_-10px_rgba(60,35,15,0.5)]" />
        </button>
      )}

      <Link
        href={`${base}/puzzles`}
        aria-label="Go to Puzzles"
        className={`hidden h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#fbd892] text-[#1a1714] transition group-hover:translate-x-0.5 ${subtitle ? "" : "sm:flex lg:max-xl:hidden"}`}
      >
        <ArrowRight className="h-5 w-5" />
      </Link>
    </div>
  );
}
