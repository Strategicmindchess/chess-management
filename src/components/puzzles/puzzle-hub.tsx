"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Chess, type Square } from "chess.js";
import type { Key } from "chessground/types";
import type { DrawShape } from "chessground/draw";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Crown,
  Eye,
  Flame,
  Loader2,
  Puzzle as PuzzleIcon,
  RotateCcw,
  Target,
  Trophy,
  XCircle,
  Zap,
} from "lucide-react";
import { PuzzleBoard, type PuzzleBoardHandle } from "./puzzle-board";
import { BoardThemePicker } from "@/components/chess/board-theme";
import {
  getMyPuzzleStatsAction,
  getMyStreakAction,
  getPuzzleLeaderboardAction,
  startPuzzleAction,
  submitPuzzleMoveAction,
} from "@/actions/puzzle-actions";
import { COMPLEXITY_LABELS, formatPoints, themeLabel, type PuzzleLevel } from "@/lib/puzzles/config";
import type { PuzzleView, MoveResult, Period, FinishedSummary } from "@/lib/puzzles/service";
import type { MyStreak } from "@/lib/streak";
import { StreakCard } from "./streak-card";

type Tab = "solve" | "stats" | "leaderboard";

const uci = (m: { from: string; to: string; promotion?: string }) => `${m.from}${m.to}${m.promotion ?? ""}`;
const parts = (u: string) => ({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u.length > 4 ? u[4] : undefined });

function destsOf(chess: Chess): Map<Key, Key[]> {
  const dests = new Map<Key, Key[]>();
  for (const m of chess.moves({ verbose: true })) {
    const list = dests.get(m.from as Key) ?? [];
    list.push(m.to as Key);
    dests.set(m.from as Key, list);
  }
  return dests;
}

export function PuzzleHub({
  levels,
  initialPuzzle,
  systemEnabled,
  initialTab,
  streak = null,
}: {
  levels: PuzzleLevel[];
  initialPuzzle: PuzzleView | null;
  systemEnabled: boolean;
  initialTab: Tab;
  /** Students: their daily puzzle streak. */
  streak?: MyStreak | null;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);

  const tabs: { key: Tab; label: string; icon: typeof PuzzleIcon }[] = [
    { key: "solve", label: "Solve", icon: PuzzleIcon },
    { key: "stats", label: "My Stats", icon: BarChart3 },
    { key: "leaderboard", label: "Leaderboard", icon: Trophy },
  ];

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="smc-page-title smc-serif text-[30px] font-bold leading-tight sm:text-[40px]">Puzzles</h1>
          <p className="smc-page-subtitle mt-1 text-[15px] sm:text-[17px]">
            Pick a level, find the best move, and climb the SMC puzzle leaderboard.
          </p>
        </div>
        <div className="smc-control inline-flex self-start rounded-full p-1">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`flex items-center gap-2 whitespace-nowrap rounded-full px-3 py-2 text-sm font-semibold transition sm:px-4 ${
                tab === t.key ? "smc-btn-gold" : "text-[#4a4038] hover:text-[#1a1714]"
              }`}
            >
              <t.icon className="h-4 w-4" /> {t.label}
            </button>
          ))}
        </div>
      </div>

      {!systemEnabled ? (
        <div className="smc-card flex flex-col items-center px-6 py-14 text-center">
          <PuzzleIcon className="mb-3 h-10 w-10 text-[#c9b597]" />
          <p className="smc-serif text-xl font-bold text-[#1a1714]">Puzzles are paused right now</p>
          <p className="mt-1 text-[#7a6e62]">Please check back soon.</p>
        </div>
      ) : tab === "solve" ? (
        <SolveTab levels={levels} initialPuzzle={initialPuzzle} initialStreak={streak} />
      ) : tab === "stats" ? (
        <StatsTab />
      ) : (
        <LeaderboardTab />
      )}
    </div>
  );
}

// ─── Solve ───────────────────────────────────────────────────────────────────

type Phase = "idle" | "loading" | "playing" | "waiting" | "solved" | "failed" | "closed";
type Feedback = { tone: "good" | "bad" | "info"; title: string; text?: string } | null;

/** After a puzzle: every position of the line, so the student can step through it. */
type Review = {
  fens: string[]; // fens[i] = position after the first i moves of `line`
  sans: string[]; // sans[i] = SAN of line[i]
  line: string[];
  index: number;
  wrongIndex?: number;
  wrongMove?: string;
  wrongSan?: string;
  showBest: boolean;
};

/** Last position the student may step to: before "View solution", not past their mistake. */
const maxIndex = (r: Review) => (r.wrongIndex !== undefined && !r.showBest ? r.wrongIndex : r.fens.length - 1);

function buildReview(startFen: string, summary: FinishedSummary): Review {
  const c = new Chess(startFen);
  const fens = [c.fen()];
  const sans: string[] = [];
  for (const m of summary.line) {
    const mv = c.move(parts(m));
    sans.push(mv.san);
    fens.push(c.fen());
  }
  let wrongSan: string | undefined;
  if (summary.wrongIndex !== undefined && summary.wrongMove) {
    try {
      wrongSan = new Chess(fens[summary.wrongIndex]).move(parts(summary.wrongMove)).san;
    } catch {
      wrongSan = summary.wrongMove;
    }
  }
  return {
    fens,
    sans,
    line: summary.line,
    index: summary.wrongIndex ?? summary.line.length,
    wrongIndex: summary.wrongIndex,
    wrongMove: summary.wrongMove,
    wrongSan,
    showBest: false,
  };
}

function SolveTab({ levels, initialPuzzle, initialStreak }: { levels: PuzzleLevel[]; initialPuzzle: PuzzleView | null; initialStreak: MyStreak | null }) {
  const board = useRef<PuzzleBoardHandle>(null);
  const boardBox = useRef<HTMLDivElement>(null);
  const chess = useRef(new Chess());
  const busyRef = useRef(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const [puzzle, setPuzzle] = useState<PuzzleView | null>(initialPuzzle);
  const [level, setLevel] = useState<string>(initialPuzzle?.level ?? levels.find((l) => l.enabled)?.key ?? "EASY");
  const [phase, setPhaseState] = useState<Phase>(initialPuzzle ? "playing" : "idle");
  // The board calls onMove straight away when a premove fires, before React
  // re-renders, so the move handler reads the phase from a ref.
  const phaseRef = useRef<Phase>(phase);
  const setPhase = useCallback((p: Phase) => {
    phaseRef.current = p;
    setPhaseState(p);
  }, []);
  const [ply, setPly] = useState(initialPuzzle?.movesPlayed ?? 0);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<FinishedSummary | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [streak, setStreak] = useState(initialStreak);
  /** Trying a missed puzzle again: checked here in the page, for practice only (no points, not in the stats). */
  const [retrying, setRetrying] = useState(false);
  const [, startTransition] = useTransition();

  const clearTimers = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  const later = (fn: () => void, ms: number) => timers.current.push(setTimeout(fn, ms));

  const draw = useCallback(
    (movable: boolean, lastUci?: string, shapes?: DrawShape[], premove = false) => {
      const c = chess.current;
      if (!puzzle) return;
      board.current?.set({
        fen: c.fen(),
        orientation: puzzle.playerColor,
        turnColor: c.turn() === "w" ? "white" : "black",
        movableColor: movable ? puzzle.playerColor : undefined,
        premoveColor: premove ? puzzle.playerColor : undefined,
        dests: destsOf(c),
        lastMove: lastUci ? [lastUci.slice(0, 2) as Key, lastUci.slice(2, 4) as Key] : undefined,
        check: c.inCheck(),
        shapes,
      });
    },
    [puzzle],
  );

  // Show one position of the finished puzzle.
  const showReview = useCallback(
    (r: Review) => {
      if (!puzzle) return;
      const c = new Chess(r.fens[r.index]);
      chess.current = c;
      const last = r.index > 0 ? r.line[r.index - 1] : undefined;
      const shapes: DrawShape[] = [];
      if (r.wrongIndex !== undefined && r.index === r.wrongIndex) {
        if (r.wrongMove) shapes.push({ orig: r.wrongMove.slice(0, 2) as Key, dest: r.wrongMove.slice(2, 4) as Key, brush: "red" });
        if (r.showBest) {
          const best = r.line[r.wrongIndex];
          shapes.push({ orig: best.slice(0, 2) as Key, dest: best.slice(2, 4) as Key, brush: "green" });
        }
      }
      draw(false, last, shapes);
    },
    [puzzle, draw],
  );

  useEffect(() => {
    if (review) showReview(review);
  }, [review, showReview]);

  // A new puzzle: bring the whole board on screen if part of it is hidden.
  const attemptId = puzzle?.attemptId;
  useEffect(() => {
    const r = boardBox.current?.getBoundingClientRect();
    if (attemptId && r && (r.top < 0 || r.bottom > window.innerHeight)) boardBox.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [attemptId]);

  // Set up the board whenever a new puzzle arrives.
  useEffect(() => {
    if (!puzzle) return;
    const c = new Chess(puzzle.fen);
    chess.current = c;
    const [setup, ...solved] = puzzle.playedMoves;
    board.current?.set({
      fen: c.fen(),
      orientation: puzzle.playerColor,
      turnColor: c.turn() === "w" ? "white" : "black",
      dests: new Map(),
      // The player may premove while the opponent's setup move is coming.
      premoveColor: solved.length === 0 ? puzzle.playerColor : undefined,
    });
    // Play the opponent's setup move (and any already-solved moves) after a beat.
    const t = setTimeout(() => {
      c.move(parts(setup));
      for (const m of solved) c.move(parts(m));
      phaseRef.current = "playing";
      busyRef.current = false;
      draw(true, puzzle.playedMoves[puzzle.playedMoves.length - 1]);
    }, 450);
    return () => clearTimeout(t);
  }, [puzzle, draw]);

  useEffect(() => clearTimers, []);

  const loadPuzzle = (lvl: string) => {
    clearTimers();
    busyRef.current = true;
    setLevel(lvl);
    setPhase("loading");
    setError(null);
    setFeedback(null);
    setSummary(null);
    setReview(null);
    setRetrying(false);
    startTransition(async () => {
      const res = await startPuzzleAction(lvl);
      if (!res.ok) {
        setError(res.error);
        setPhase(puzzle ? "playing" : "idle");
        busyRef.current = false;
        return;
      }
      setPly(res.data.movesPlayed);
      setPuzzle(res.data);
      setPhase("playing");
    });
  };

  /** Start a missed puzzle over. Its answer is already known to the page, so nothing is sent or scored. */
  const retry = () => {
    if (!puzzle || !summary) return;
    clearTimers();
    setReview(null);
    setRetrying(true);
    setPly(0);
    busyRef.current = true;
    setPhase("playing");
    setFeedback({ tone: "info", title: `Try again as ${puzzle.playerColor === "white" ? "White" : "Black"}`, text: "For practice: this puzzle gives no points any more." });
    const c = new Chess(puzzle.fen);
    chess.current = c;
    draw(false);
    later(() => {
      c.move(parts(summary.line[0]));
      busyRef.current = false;
      draw(true, summary.line[0]);
    }, 450);
  };

  /** The same check the server does, for a retry. The move is already on the board. */
  const checkRetry = (played: string, summary: FinishedSummary): MoveResult => {
    const clean: FinishedSummary = { ...summary, wrongIndex: undefined, wrongMove: undefined };
    const idx = 1 + 2 * ply;
    const mate = chess.current.isCheckmate();
    if (played !== clean.line[idx] && !mate) return { result: "wrong", summary: { ...clean, wrongIndex: idx, wrongMove: played } };
    if (idx < clean.line.length - 1 && !mate) return { result: "correct", reply: clean.line[idx + 1], movesPlayed: ply + 1 };
    return { result: "solved", points: 0, firstSolve: false, summary: clean };
  };

  const onMove = (from: Key, to: Key) => {
    if (!puzzle || phaseRef.current !== "playing" || busyRef.current) {
      draw(phaseRef.current === "playing");
      return;
    }
    const c = chess.current;
    const piece = c.get(from as Square);
    const promotion = piece?.type === "p" && (to[1] === "8" || to[1] === "1") ? "q" : undefined;
    let move;
    try {
      move = c.move({ from, to, promotion });
    } catch {
      draw(true);
      return;
    }
    busyRef.current = true;
    const played = uci(move);
    if (retrying && summary) {
      handleResult(checkRetry(played, summary), played, move.san);
      return;
    }
    setPhase("waiting");
    // While the move is checked and the reply comes, a premove can be queued.
    draw(false, played, undefined, true);
    setFeedback({ tone: "info", title: "Checking your move…" });
    const thisPly = ply;
    startTransition(async () => {
      const res = await submitPuzzleMoveAction(puzzle.attemptId, thisPly, played);
      if (!res.ok) {
        c.undo();
        draw(true);
        setPhase("playing");
        setFeedback(null);
        setError(res.error);
        busyRef.current = false;
        return;
      }
      handleResult(res.data, played, move.san);
    });
  };

  const handleResult = (r: MoveResult, played: string, san: string) => {
    const c = chess.current;
    if (r.result === "correct") {
      setPhase("waiting");
      setPly(r.movesPlayed);
      setFeedback({ tone: "good", title: `${san} is correct!`, text: "Keep going — find the next best move." });
      draw(false, played, [{ orig: played.slice(2, 4) as Key, brush: "green" }], true);
      later(() => {
        c.move(parts(r.reply));
        setPhase("playing");
        busyRef.current = false;
        // A queued premove plays itself here.
        draw(true, r.reply);
      }, 300);
      return;
    }
    if (!puzzle) return;
    // On a retry the full answer stays known, also when a different checkmate was found.
    if (!retrying) setSummary(r.summary);
    busyRef.current = false;
    if (r.result === "solved") {
      setPhase("solved");
      setFeedback({
        tone: "good",
        title: "Solved!",
        text: retrying
          ? "Well done — you found it this time. No points for a retry."
          : r.firstSolve
            ? `You earned +${formatPoints(r.points)} points.`
            : "You've had this puzzle before, so no new points this time.",
      });
      if (!retrying && streak) void getMyStreakAction().then((s) => s.ok && setStreak(s.data)).catch(() => undefined);
      draw(false, played, [{ orig: played.slice(2, 4) as Key, brush: "green" }]);
      later(() => setReview(buildReview(puzzle.fen, r.summary)), 700);
    } else if (r.result === "wrong") {
      setPhase("failed");
      const rv = buildReview(puzzle.fen, r.summary);
      setFeedback({
        tone: "bad",
        title: "Not quite",
        text: `${rv.wrongSan ?? san} isn't the best move here. ${retrying ? "Try once more, or view the solution." : "No points for this one, but you can try it again."}`,
      });
      draw(false, played, [{ orig: played.slice(2, 4) as Key, brush: "red" }]);
      // Take the move back and show it as a red arrow.
      later(() => setReview(rv), 800);
    } else {
      setPhase("closed");
      setFeedback({
        tone: "info",
        title: "This puzzle was closed",
        text: "It was finished in another tab, or you changed level. Load the next puzzle to continue.",
      });
      if (r.summary) setReview(buildReview(puzzle.fen, r.summary));
      else draw(false);
    }
  };

  const goTo = useCallback((i: number) => {
    clearTimers();
    setReview((r) => (r ? { ...r, index: Math.max(1, Math.min(maxIndex(r), i)) } : r));
  }, []);

  const showSolution = () => {
    if (!review || review.wrongIndex === undefined) return;
    clearTimers();
    const start = review.wrongIndex;
    setReview({ ...review, index: start, showBest: true });
    setFeedback((f) => (f ? { ...f, text: `The best move was ${review.sans[start]}. Use ◀ ▶ to replay it.` } : f));
    for (let i = start + 1; i <= review.line.length; i++) {
      later(() => setReview((r) => (r ? { ...r, index: i } : r)), 900 * (i - start));
    }
  };

  // ← → Home End to step through the finished puzzle.
  useEffect(() => {
    if (!review) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
      const map: Record<string, number> = {
        ArrowLeft: review.index - 1,
        ArrowRight: review.index + 1,
        Home: 1,
        End: maxIndex(review),
      };
      if (e.key in map) {
        e.preventDefault();
        goTo(map[e.key]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [review, goTo]);

  const current = levels.find((l) => l.key === level);
  const busy = phase === "loading" || phase === "waiting";
  const finished = phase === "solved" || phase === "failed" || phase === "closed";

  const tone = {
    good: "border-[#bfe3c6] bg-[#e8f6ea] text-[#17692f]",
    bad: "border-[#f2c4bd] bg-[#fdecea] text-[#a1281b]",
    info: "border-[#efe5d7] bg-[#f8f1e6] text-[#4a4038]",
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Phones: the floating coach button would cover the board here. */}
      <style>{`@media (max-width: 1023px){[aria-label="Psychology Coach"]{display:none!important}}`}</style>

      {error && <p className="rounded-xl bg-[#fdecea] px-4 py-3 text-sm font-medium text-[#a1281b]">{error}</p>}

      <div className="grid grid-cols-1 gap-4 sm:gap-6 lg:grid-cols-[minmax(0,1fr)_300px] xl:grid-cols-[auto_minmax(300px,1fr)]">
        {/* Board, with the result right underneath so phones see it without scrolling */}
        {/* Sized to the screen height too, so the whole board shows without scrolling. */}
        <div ref={boardBox} className="smc-card relative mx-auto w-full max-w-[min(820px,max(300px,calc(100dvh_-_200px)))] scroll-mt-24 p-2 sm:p-3 xl:w-[clamp(480px,calc(100dvh_-_200px),820px)] xl:max-w-none">
          <PuzzleBoard ref={board} onMove={onMove} premoves />
          {!puzzle && (
            <div className="absolute inset-2 flex flex-col items-center justify-center rounded-xl bg-[#faf5ef]/90 px-4 text-center sm:inset-4">
              <PuzzleIcon className="mb-3 h-12 w-12 text-[#c8892a]" />
              <p className="smc-serif text-2xl font-bold text-[#1a1714]">Ready for a puzzle?</p>
              <p className="mb-5 mt-1 text-[#4a4038]">Choose a level, or start with {current?.label ?? "Easy"}.</p>
              <button type="button" onClick={() => loadPuzzle(level)} disabled={busy} className="smc-btn-gold flex items-center gap-2 px-6 py-3">
                {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Zap className="h-5 w-5" />} Start solving
              </button>
            </div>
          )}

          {puzzle && (
            <div className="mt-2 space-y-2 sm:mt-3">
              {feedback ? (
                <div role="status" aria-live="polite" className={`rounded-xl border px-4 py-3 ${tone[feedback.tone]}`}>
                  <p className="flex items-center gap-2 text-[17px] font-bold">
                    {feedback.tone === "good" ? (
                      <CheckCircle2 className="h-5 w-5 shrink-0" />
                    ) : feedback.tone === "bad" ? (
                      <XCircle className="h-5 w-5 shrink-0" />
                    ) : phase === "waiting" ? (
                      <Loader2 className="h-5 w-5 shrink-0 animate-spin" />
                    ) : null}
                    {feedback.title}
                  </p>
                  {feedback.text && <p className="mt-0.5 text-[14px] font-medium opacity-90">{feedback.text}</p>}
                </div>
              ) : (
                <div className="rounded-xl border border-[#efe5d7] bg-[#fffcf8] px-4 py-3">
                  <p className="text-[16px] font-bold text-[#1a1714]">
                    {phase === "loading" ? "Loading puzzle…" : `Your turn — play as ${puzzle.playerColor === "white" ? "White" : "Black"}`}
                  </p>
                  <p className="text-[13px] text-[#7a6e62]">
                    Move {Math.min(ply + 1, puzzle.totalPlayerMoves)} of {puzzle.totalPlayerMoves} · {retrying ? "practice, no points" : "one wrong move ends the puzzle"}
                  </p>
                </div>
              )}

              {finished && (
                <div className="flex flex-wrap items-center gap-2">
                  {review && (
                  <div className="flex items-center rounded-full border border-[#e7dac6] bg-white p-0.5">
                    {[
                      { icon: ChevronsLeft, label: "First move", to: 1 },
                      { icon: ChevronLeft, label: "Previous move", to: review.index - 1 },
                      { icon: ChevronRight, label: "Next move", to: review.index + 1 },
                      { icon: ChevronsRight, label: "Last move", to: maxIndex(review) },
                    ].map((b) => (
                      <button
                        key={b.label}
                        type="button"
                        aria-label={b.label}
                        title={b.label}
                        onClick={() => goTo(b.to)}
                        className="flex h-10 w-10 items-center justify-center rounded-full text-[#1a1714] hover:bg-[#f8f1e6] active:bg-[#fbe8c4]"
                      >
                        <b.icon className="h-5 w-5" />
                      </button>
                    ))}
                  </div>
                  )}
                  {phase === "failed" && review && !review.showBest && (
                    <button
                      type="button"
                      onClick={showSolution}
                      className="flex h-11 items-center gap-2 rounded-full border border-[#1a1714]/60 bg-white px-4 font-semibold text-[#1a1714] hover:bg-[#f8f1e6]"
                    >
                      <Eye className="h-4 w-4" /> View solution
                    </button>
                  )}
                  {phase === "failed" && summary && (
                    <button
                      type="button"
                      onClick={retry}
                      className="flex h-11 items-center gap-2 rounded-full border border-[#1a1714]/60 bg-white px-4 font-semibold text-[#1a1714] hover:bg-[#f8f1e6]"
                      data-testid="retry"
                    >
                      <RotateCcw className="h-4 w-4" /> Retry
                    </button>
                  )}
                  <button type="button" onClick={() => loadPuzzle(level)} className="smc-btn-gold flex h-11 items-center gap-2 px-5">
                    Next puzzle <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Beside the board (below it on phones): difficulty, streak, puzzle info */}
        <div className="space-y-4">
          <div className="smc-card p-4 sm:p-5" data-testid="levels">
            <p className="mb-2.5 text-[15px] font-bold text-[#1a1714]">Difficulty</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-1" role="group" aria-label="Difficulty, from easiest to hardest">
              {levels.map((l) => {
                const active = l.key === level;
                return (
                  <button
                    key={l.key}
                    type="button"
                    aria-pressed={active}
                    disabled={!l.enabled || busy}
                    onClick={() => loadPuzzle(l.key)}
                    className={`rounded-xl border px-3 py-2 text-left transition disabled:cursor-not-allowed disabled:opacity-50 lg:flex lg:items-center lg:justify-between lg:gap-3 ${
                      active ? "border-[#e0a43a] bg-[#fbe8c4] shadow-[0_6px_16px_-8px_rgba(196,136,36,0.6)]" : "border-[#efe5d7] bg-[#fffcf8] hover:border-[#e0a43a]/60"
                    }`}
                  >
                    <span className="block text-[14px] font-bold text-[#1a1714]">{l.label}</span>
                    <span className="block whitespace-nowrap text-[11px] text-[#7a6e62] sm:text-[12px]">
                      {l.minRating}–{l.maxRating} · {l.basePoints} pt{l.basePoints === 1 ? "" : "s"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          {streak && <StreakCard streak={streak} />}
          <div className="smc-card p-5 sm:p-6">
            {puzzle ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[#fbe8c4] px-3 py-1 text-[13px] font-bold text-[#7a581f]">{puzzle.levelLabel}</span>
                  <span className="rounded-full bg-[#f3ece2] px-3 py-1 text-[13px] font-semibold text-[#4a4038]">Rating {puzzle.rating}</span>
                </div>

                {review ? (
                  <div className="mt-4">
                    <p className="mb-2 text-[13px] font-semibold text-[#7a6e62]">
                      Moves — tap one, or use ◀ ▶ (arrow keys on a computer)
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {review.sans.map((s, i) => {
                        if (i === 0) return null; // opponent's setup move
                        if (i >= maxIndex(review)) return null; // not revealed yet
                        const active = review.index === i + 1;
                        const mine = i % 2 === 1;
                        const isWrongSpot = review.wrongIndex === i;
                        return (
                          <button
                            key={i}
                            type="button"
                            onClick={() => goTo(i + 1)}
                            className={`rounded-lg border px-2.5 py-1 text-[14px] font-semibold transition ${
                              active
                                ? "border-[#e0a43a] bg-[#fbe8c4] text-[#1a1714]"
                                : isWrongSpot
                                  ? "border-[#bfe3c6] bg-[#e8f6ea] text-[#17692f]"
                                  : mine
                                    ? "border-[#efe5d7] bg-white text-[#1a1714]"
                                    : "border-transparent bg-[#f3ece2] text-[#4a4038]"
                            }`}
                          >
                            {s}
                          </button>
                        );
                      })}
                    </div>
                    {review.wrongSan && (
                      <p className="mt-3 text-[14px] text-[#4a4038]">
                        You played <span className="font-bold text-[#a1281b]">{review.wrongSan}</span>
                        {review.showBest && (
                          <>
                            {" "}· best was <span className="font-bold text-[#17692f]">{review.sans[review.wrongIndex!]}</span>
                          </>
                        )}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="mt-4 text-[#4a4038]">
                    Find the best move for {puzzle.playerColor === "white" ? "White" : "Black"}. Every move is checked by SMC.
                  </p>
                )}

                {summary && (
                  <div className="mt-5 border-t border-[#efe5d7] pt-4 text-sm">
                    <p className="font-semibold text-[#1a1714]">{COMPLEXITY_LABELS[summary.complexity]}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {summary.themes.slice(0, 6).map((t) => (
                        <span key={t} className="rounded-full border border-[#efe5d7] px-2.5 py-0.5 text-[12px] text-[#4a4038]">
                          {themeLabel(t)}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </>
            ) : (
              <div>
                <p className="smc-serif text-[22px] font-bold text-[#1a1714]">How scoring works</p>
                <p className="mt-2 text-[#4a4038]">
                  Points = level base points × puzzle type. Harder levels and deeper combinations earn more. You only score
                  once per puzzle, and only for a correct solve.
                </p>
              </div>
            )}
          </div>

          <BoardThemePicker />

          <div className="smc-card hidden p-5 text-sm text-[#4a4038] sm:block sm:p-6">
            <p className="mb-2 font-bold text-[#1a1714]">Tips</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>The opponent moves first — then it&apos;s your turn.</li>
              <li>Look for checks, captures and threats.</li>
              <li>Pawns promote to a queen automatically.</li>
              <li>Missed one? Press Retry to practise it again (no points).</li>
              <li>After a puzzle, use ◀ ▶ or the arrow keys to replay the moves.</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Stats ───────────────────────────────────────────────────────────────────

type Stats = Extract<Awaited<ReturnType<typeof getMyPuzzleStatsAction>>, { ok: true }>["data"];

function StatsTab() {
  const [stats, setStats] = useState<Stats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getMyPuzzleStatsAction().then((r) => (r.ok ? setStats(r.data) : setError(r.error)));
  }, []);

  if (error) return <p className="rounded-xl bg-[#fdecea] px-4 py-3 text-sm text-[#a1281b]">{error}</p>;
  if (!stats) return <LoadingCard />;

  const t = stats.totals;
  const maxDay = Math.max(1, ...stats.last30.map((d) => d.attempts));
  const tiles = [
    { label: "Attempted", value: t.attempts },
    { label: "Correct", value: t.correct },
    { label: "Incorrect", value: t.incorrect },
    { label: "Accuracy", value: `${t.accuracy}%` },
    { label: "Total Points", value: formatPoints(t.points) },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-5">
        {tiles.map((x) => (
          <div key={x.label} className="smc-card !rounded-2xl p-5">
            <p className="text-[13px] font-semibold text-[#7a6e62]">{x.label}</p>
            <p className="mt-1 text-[28px] font-bold text-[#1a1714]">{x.value}</p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <div className="smc-card overflow-x-auto p-5 sm:p-6">
          <h2 className="smc-serif mb-4 text-xl font-bold">By difficulty</h2>
          <table className="w-full min-w-[420px] text-sm">
            <thead>
              <tr className="text-left text-[#7a6e62]">
                <th className="pb-2 font-semibold">Level</th>
                <th className="pb-2 text-right font-semibold">Tried</th>
                <th className="pb-2 text-right font-semibold">Correct</th>
                <th className="pb-2 text-right font-semibold">Accuracy</th>
                <th className="pb-2 text-right font-semibold">Points</th>
              </tr>
            </thead>
            <tbody>
              {stats.levels.map((l) => (
                <tr key={l.key} className="border-t border-[#efe5d7]">
                  <td className="py-2 font-semibold text-[#1a1714]">{l.label}</td>
                  <td className="py-2 text-right">{l.attempts}</td>
                  <td className="py-2 text-right">{l.correct}</td>
                  <td className="py-2 text-right">{l.accuracy}%</td>
                  <td className="py-2 text-right font-semibold">{formatPoints(l.points)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="smc-card p-5 sm:p-6">
          <h2 className="smc-serif mb-1 text-xl font-bold">Daily activity</h2>
          <p className="mb-4 text-[13px] text-[#7a6e62]">Puzzles tried each day, last 30 days</p>
          <div className="flex h-36 items-end gap-[3px]">
            {stats.last30.map((d) => (
              <div key={d.day} className="group relative flex h-full flex-1 items-end" title={`${d.day}: ${d.attempts} tried, ${d.correct} correct`}>
                <div
                  className={`w-full rounded-t ${d.attempts ? "bg-[#e0a43a]" : "bg-[#efe5d7]"}`}
                  style={{ height: `${Math.max(4, (d.attempts / maxDay) * 100)}%` }}
                />
              </div>
            ))}
          </div>
          {stats.monthly.length > 0 && (
            <div className="mt-5 border-t border-[#efe5d7] pt-4">
              <p className="mb-2 text-[13px] font-semibold text-[#7a6e62]">Monthly</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {stats.monthly.map((m) => (
                  <div key={m.month} className="rounded-xl bg-[#f8f1e6] px-3 py-2 text-sm">
                    <p className="font-bold text-[#1a1714]">{m.month}</p>
                    <p className="text-[#4a4038]">
                      {m.correct}/{m.attempts} · {formatPoints(m.points)} pts
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div className="smc-card overflow-x-auto p-5 sm:p-6">
        <h2 className="smc-serif mb-4 text-xl font-bold">History</h2>
        {stats.history.length === 0 ? (
          <p className="text-[#7a6e62]">No puzzles yet — head to Solve to start.</p>
        ) : (
          <table className="w-full min-w-[560px] text-sm">
            <thead>
              <tr className="text-left text-[#7a6e62]">
                <th className="pb-2 font-semibold">Date</th>
                <th className="pb-2 font-semibold">Level</th>
                <th className="pb-2 font-semibold">Rating</th>
                <th className="pb-2 font-semibold">Type</th>
                <th className="pb-2 font-semibold">Result</th>
                <th className="pb-2 text-right font-semibold">Points</th>
              </tr>
            </thead>
            <tbody>
              {stats.history.map((h) => (
                <tr key={h.id} className="border-t border-[#efe5d7]">
                  <td className="py-2 whitespace-nowrap">{h.finishedAt ? new Date(h.finishedAt).toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "—"}</td>
                  <td className="py-2">{h.level}</td>
                  <td className="py-2">{h.rating}</td>
                  <td className="py-2">{COMPLEXITY_LABELS[h.complexity]}</td>
                  <td className="py-2">
                    {h.solved ? (
                      <span className="font-semibold text-[#1d7a35]">Correct</span>
                    ) : (
                      <span className="font-semibold text-[#a1281b]">Incorrect</span>
                    )}
                  </td>
                  <td className="py-2 text-right font-semibold">{formatPoints(h.points)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

// ─── Leaderboard ─────────────────────────────────────────────────────────────

type Board = Extract<Awaited<ReturnType<typeof getPuzzleLeaderboardAction>>, { ok: true }>["data"];

function Avatar({ name, photoUrl, size = 44 }: { name: string; photoUrl: string | null; size?: number }) {
  const initials = name.split(" ").filter(Boolean).map((n) => n[0]).join("").slice(0, 2).toUpperCase();
  return photoUrl ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={photoUrl} alt={name} width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
  ) : (
    <span className="flex shrink-0 items-center justify-center rounded-full bg-[#5a3a24] font-bold text-[#fff8ed]" style={{ width: size, height: size, fontSize: size * 0.36 }}>
      {initials}
    </span>
  );
}

function LeaderboardTab() {
  const [period, setPeriod] = useState<Period>("MONTHLY");
  const [data, setData] = useState<Board | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Students and coaches share one leaderboard (and the prizes); filter it here.
  const [who, setWho] = useState<"ALL" | "STUDENT" | "COACH">("ALL");
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const shown = data && data.enabled
    ? data.top.filter((r) => (who === "ALL" || r.role === who) && (!q || r.name.toLowerCase().includes(q)))
    : [];

  useEffect(() => {
    setData(null);
    getPuzzleLeaderboardAction(period).then((r) => (r.ok ? setData(r.data) : setError(r.error)));
  }, [period]);

  const periods: { key: Period; label: string }[] = [
    { key: "WEEKLY", label: "This Week" },
    { key: "MONTHLY", label: "This Month" },
    { key: "OVERALL", label: "All Time" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2">
        {periods.map((p) => (
          <button
            key={p.key}
            type="button"
            onClick={() => setPeriod(p.key)}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
              period === p.key ? "smc-btn-gold" : "smc-control text-[#4a4038] hover:text-[#1a1714]"
            }`}
          >
            {p.label}
          </button>
        ))}
        <span className="mx-1 hidden h-6 w-px bg-[#e3d8c9] sm:block" />
        {([["ALL", "Everyone"], ["STUDENT", "Students"], ["COACH", "Coaches"]] as const).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setWho(k)}
            aria-pressed={who === k}
            className={`rounded-full px-4 py-2 text-sm font-semibold transition ${
              who === k ? "bg-[#3a2210] text-white" : "smc-control text-[#4a4038] hover:text-[#1a1714]"
            }`}
          >
            {label}
          </button>
        ))}
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Find a player…"
          aria-label="Find a player"
          className="smc-control h-10 min-w-0 flex-1 rounded-full px-4 text-sm text-[#1a1714] outline-none sm:max-w-[240px]"
        />
      </div>

      {error ? (
        <p className="rounded-xl bg-[#fdecea] px-4 py-3 text-sm text-[#a1281b]">{error}</p>
      ) : !data ? (
        <LoadingCard />
      ) : !data.enabled ? (
        <div className="smc-card px-6 py-12 text-center text-[#7a6e62]">The puzzle leaderboard is hidden right now.</div>
      ) : data.top.length === 0 ? (
        <div className="smc-card flex flex-col items-center px-6 py-12 text-center">
          <Trophy className="mb-3 h-10 w-10 text-[#c9b597]" />
          <p className="font-semibold text-[#1a1714]">No scores yet for this period.</p>
          <p className="text-[#7a6e62]">Solve a puzzle to be the first on the board!</p>
        </div>
      ) : (
        <>
          {/* SMC Puzzle Champion */}
          <div className="smc-card flex flex-col items-center gap-5 bg-gradient-to-br from-[#fff8ea] to-[#fbe8c4] p-6 sm:flex-row sm:p-7">
            <div className="relative">
              <Crown className="absolute -top-5 left-1/2 h-7 w-7 -translate-x-1/2 fill-[#e0a43a] text-[#c8892a]" />
              <div className="rounded-full ring-4 ring-[#e0a43a]">
                <Avatar name={data.top[0].name} photoUrl={data.top[0].photoUrl} size={84} />
              </div>
            </div>
            <div className="text-center sm:text-left">
              <p className="text-[13px] font-bold uppercase tracking-[0.12em] text-[#a87412]">SMC Puzzle Champion</p>
              <p className="smc-serif mt-1 text-[28px] font-bold text-[#1a1714]">{data.top[0].name}</p>
              <p className="text-[#4a4038]">
                <span className="font-bold text-[#1a1714]">{formatPoints(data.top[0].points)}</span> points ·{" "}
                <span className="font-bold text-[#1a1714]">{data.top[0].uniqueSolves}</span> correct solves
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1fr_340px]">
            {/* Rankings (overall rank, so prizes stay the same whatever the filter) */}
            <div className="smc-card overflow-x-auto p-5 sm:p-6">
              <h2 className="smc-serif mb-4 text-xl font-bold">
                {who === "ALL" && !q ? "Top 10" : who === "COACH" ? "Coaches" : who === "STUDENT" ? "Students" : "Players"}
              </h2>
              <table className="w-full min-w-[480px] text-sm">
                <thead>
                  <tr className="text-left text-[#7a6e62]">
                    <th className="pb-2 font-semibold">#</th>
                    <th className="pb-2 font-semibold">Player</th>
                    <th className="pb-2 text-right font-semibold">Points</th>
                    <th className="pb-2 text-right font-semibold">Solves</th>
                    <th className="pb-2 text-right font-semibold">Accuracy</th>
                  </tr>
                </thead>
                <tbody>
                  {(who === "ALL" && !q ? shown.slice(0, 10) : shown.slice(0, 50)).map((r) => (
                    <tr key={r.userId} className={`border-t border-[#efe5d7] ${data.me?.userId === r.userId ? "bg-[#fbe8c4]/60" : ""}`}>
                      <td className="py-2.5 pl-1 font-bold text-[#a87412]">{r.rank}</td>
                      <td className="py-2.5">
                        <span className="flex items-center gap-3">
                          <Avatar name={r.name} photoUrl={r.photoUrl} size={34} />
                          <span className="font-semibold text-[#1a1714]">{r.name}</span>
                          {r.role === "COACH" && <span className="rounded-full bg-[#2a1d14] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white">Coach</span>}
                        </span>
                      </td>
                      <td className="py-2.5 text-right font-bold text-[#1a1714]">{formatPoints(r.points)}</td>
                      <td className="py-2.5 text-right">{r.uniqueSolves}</td>
                      <td className="py-2.5 text-right">{r.accuracy}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {shown.length === 0 && <p className="py-6 text-center text-sm text-[#7a6e62]">Nobody matches this filter yet.</p>}
              {data.me && data.me.rank > 10 && who === "ALL" && !q && (
                <p className="mt-4 rounded-xl bg-[#f8f1e6] px-4 py-3 text-sm text-[#1a1714]">
                  You&apos;re <span className="font-bold">#{data.me.rank}</span> with {formatPoints(data.me.points)} points. Keep solving!
                </p>
              )}
            </div>

            {/* Badges */}
            <div className="space-y-4">
              {[
                { icon: Flame, title: "Most Active", b: data.badges.mostActive, unit: "correct solves" },
                {
                  icon: Target,
                  title: "Highest Accuracy",
                  b: data.badges.highestAccuracy,
                  unit: "%",
                  note: `min. ${data.minAttemptsForAccuracyBadge} attempts`,
                },
                { icon: CheckCircle2, title: "Consistent Solver", b: data.badges.consistentSolver, unit: "active days" },
              ].map((x) => (
                <div key={x.title} className="smc-card flex items-center gap-4 !rounded-2xl p-4">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#fbe8c4] text-[#a87412]">
                    <x.icon className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[13px] font-bold text-[#a87412]">{x.title}</p>
                    {x.b ? (
                      <p className="truncate text-[15px] font-semibold text-[#1a1714]">
                        {x.b.name} · {x.unit === "%" ? `${x.b.value}%` : `${x.b.value} ${x.unit}`}
                      </p>
                    ) : (
                      <p className="text-[14px] text-[#7a6e62]">Not awarded yet{x.note ? ` (${x.note})` : ""}</p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function LoadingCard() {
  return (
    <div className="smc-card flex items-center justify-center py-16">
      <Loader2 className="h-7 w-7 animate-spin text-[#c8892a]" />
    </div>
  );
}
