"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { Chess, type Square } from "chess.js";
import type { Key } from "chessground/types";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Crown,
  Eye,
  Flame,
  Loader2,
  Puzzle as PuzzleIcon,
  Target,
  Trophy,
  XCircle,
  Zap,
} from "lucide-react";
import { PuzzleBoard, type PuzzleBoardHandle } from "./puzzle-board";
import {
  getMyPuzzleStatsAction,
  getPuzzleLeaderboardAction,
  getPuzzleSolutionAction,
  startPuzzleAction,
  submitPuzzleMoveAction,
} from "@/actions/puzzle-actions";
import { COMPLEXITY_LABELS, formatPoints, themeLabel, type PuzzleLevel } from "@/lib/puzzles/config";
import type { PuzzleView, MoveResult, Period, FinishedSummary } from "@/lib/puzzles/service";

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
}: {
  levels: PuzzleLevel[];
  initialPuzzle: PuzzleView | null;
  systemEnabled: boolean;
  initialTab: Tab;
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
        <SolveTab levels={levels} initialPuzzle={initialPuzzle} />
      ) : tab === "stats" ? (
        <StatsTab />
      ) : (
        <LeaderboardTab />
      )}
    </div>
  );
}

// ─── Solve ───────────────────────────────────────────────────────────────────

type Phase = "idle" | "loading" | "playing" | "waiting" | "solved" | "failed";

function SolveTab({ levels, initialPuzzle }: { levels: PuzzleLevel[]; initialPuzzle: PuzzleView | null }) {
  const board = useRef<PuzzleBoardHandle>(null);
  const chess = useRef(new Chess());
  const [puzzle, setPuzzle] = useState<PuzzleView | null>(initialPuzzle);
  const [level, setLevel] = useState<string>(initialPuzzle?.level ?? levels.find((l) => l.enabled)?.key ?? "EASY");
  const [phase, setPhase] = useState<Phase>(initialPuzzle ? "playing" : "idle");
  const [ply, setPly] = useState(initialPuzzle?.movesPlayed ?? 0);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ points: number; firstSolve: boolean } | null>(null);
  const [summary, setSummary] = useState<FinishedSummary | null>(null);
  const [solution, setSolution] = useState<string[] | null>(null);
  const [, startTransition] = useTransition();

  const draw = useCallback(
    (movable: boolean, lastUci?: string) => {
      const c = chess.current;
      if (!puzzle) return;
      board.current?.set({
        fen: c.fen(),
        orientation: puzzle.playerColor,
        turnColor: c.turn() === "w" ? "white" : "black",
        movableColor: movable ? puzzle.playerColor : undefined,
        dests: destsOf(c),
        lastMove: lastUci ? [lastUci.slice(0, 2) as Key, lastUci.slice(2, 4) as Key] : undefined,
        check: c.inCheck(),
      });
    },
    [puzzle],
  );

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
    });
    // Play the opponent's setup move (and any already-solved moves) after a beat.
    const t = setTimeout(() => {
      c.move(parts(setup));
      for (const m of solved) c.move(parts(m));
      draw(true, puzzle.playedMoves[puzzle.playedMoves.length - 1]);
    }, 450);
    return () => clearTimeout(t);
  }, [puzzle, draw]);

  const loadPuzzle = (lvl: string) => {
    setLevel(lvl);
    setPhase("loading");
    setError(null);
    setMessage(null);
    setResult(null);
    setSummary(null);
    setSolution(null);
    startTransition(async () => {
      const res = await startPuzzleAction(lvl);
      if (!res.ok) {
        setError(res.error);
        setPhase(puzzle ? "playing" : "idle");
        return;
      }
      setPly(res.data.movesPlayed);
      setPuzzle(res.data);
      setPhase("playing");
    });
  };

  const onMove = (from: Key, to: Key) => {
    if (!puzzle || phase !== "playing") return;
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
    const played = uci(move);
    draw(false, played);
    setPhase("waiting");
    setMessage(null);
    const thisPly = ply;
    startTransition(async () => {
      const res = await submitPuzzleMoveAction(puzzle.attemptId, thisPly, played);
      if (!res.ok) {
        c.undo();
        draw(true);
        setPhase("playing");
        setError(res.error);
        return;
      }
      handleResult(res.data, played);
    });
  };

  const handleResult = (r: MoveResult, played: string) => {
    const c = chess.current;
    if (r.result === "correct") {
      setPly(r.movesPlayed);
      setMessage("Good move! Keep going…");
      setTimeout(() => {
        c.move(parts(r.reply));
        draw(true, r.reply);
        setPhase("playing");
      }, 380);
    } else if (r.result === "solved") {
      setPhase("solved");
      setResult({ points: r.points, firstSolve: r.firstSolve });
      setSummary(r.summary);
      setMessage(null);
      draw(false, played);
    } else {
      // Show the wrong move briefly, then take it back.
      setPhase("failed");
      setSummary(r.summary);
      setSolution(r.solution);
      setMessage(null);
      setTimeout(() => {
        c.undo();
        draw(false);
      }, 700);
    }
  };

  const showSolution = async () => {
    if (!puzzle) return;
    let line = solution;
    if (!line) {
      const res = await getPuzzleSolutionAction(puzzle.attemptId);
      if (!res.ok || !res.data) return;
      line = res.data.slice(1 + 2 * ply);
    }
    const c = chess.current;
    line.forEach((m, i) =>
      setTimeout(() => {
        try {
          c.move(parts(m));
          draw(false, m);
        } catch {
          /* already shown */
        }
      }, 600 * (i + 1)),
    );
    setSolution([]);
  };

  const current = levels.find((l) => l.key === level);
  const busy = phase === "loading" || phase === "waiting";

  return (
    <div className="space-y-5">
      {/* Level picker */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {levels.map((l) => {
          const active = l.key === level;
          return (
            <button
              key={l.key}
              type="button"
              disabled={!l.enabled || busy}
              onClick={() => loadPuzzle(l.key)}
              className={`rounded-2xl border px-4 py-3 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${
                active
                  ? "border-[#e0a43a] bg-[#fbe8c4] shadow-[0_6px_16px_-8px_rgba(196,136,36,0.6)]"
                  : "border-[#efe5d7] bg-[#fffcf8] hover:border-[#e0a43a]/60"
              }`}
            >
              <p className="text-[15px] font-bold text-[#1a1714]">{l.label}</p>
              <p className="text-[12px] text-[#7a6e62]">
                {l.minRating}–{l.maxRating} · {l.basePoints} pt{l.basePoints === 1 ? "" : "s"}
              </p>
            </button>
          );
        })}
      </div>

      {error && <p className="rounded-xl bg-[#fdecea] px-4 py-3 text-sm font-medium text-[#a1281b]">{error}</p>}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,560px)_1fr]">
        {/* Board */}
        <div className="smc-card relative mx-auto w-full max-w-[560px] p-3 sm:p-4">
          <PuzzleBoard ref={board} onMove={onMove} />
          {!puzzle && (
            <div className="absolute inset-3 flex flex-col items-center justify-center rounded-xl bg-[#faf5ef]/90 text-center sm:inset-4">
              <PuzzleIcon className="mb-3 h-12 w-12 text-[#c8892a]" />
              <p className="smc-serif text-2xl font-bold text-[#1a1714]">Ready for a puzzle?</p>
              <p className="mb-5 mt-1 text-[#4a4038]">Choose a level above, or start with {current?.label ?? "Easy"}.</p>
              <button type="button" onClick={() => loadPuzzle(level)} disabled={busy} className="smc-btn-gold flex items-center gap-2 px-6 py-3">
                {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Zap className="h-5 w-5" />} Start solving
              </button>
            </div>
          )}
        </div>

        {/* Info panel */}
        <div className="space-y-4">
          <div className="smc-card p-5 sm:p-6">
            {puzzle ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-[#fbe8c4] px-3 py-1 text-[13px] font-bold text-[#7a581f]">{puzzle.levelLabel}</span>
                  <span className="rounded-full bg-[#f3ece2] px-3 py-1 text-[13px] font-semibold text-[#4a4038]">Rating {puzzle.rating}</span>
                </div>

                {phase === "solved" && result ? (
                  <div className="mt-5">
                    <p className="flex items-center gap-2 text-[22px] font-bold text-[#1d7a35]">
                      <CheckCircle2 className="h-7 w-7" /> Solved!
                    </p>
                    <p className="mt-1 text-[#4a4038]">
                      {result.firstSolve ? (
                        <>
                          You earned <span className="font-bold text-[#a87412]">+{formatPoints(result.points)} points</span>.
                        </>
                      ) : (
                        "You've solved this puzzle before, so no new points this time."
                      )}
                    </p>
                  </div>
                ) : phase === "failed" ? (
                  <div className="mt-5">
                    <p className="flex items-center gap-2 text-[22px] font-bold text-[#a1281b]">
                      <XCircle className="h-7 w-7" /> Not quite
                    </p>
                    <p className="mt-1 text-[#4a4038]">That wasn&apos;t the best move. No points for this one — try the next!</p>
                  </div>
                ) : (
                  <div className="mt-5">
                    <p className="smc-serif text-[22px] font-bold text-[#1a1714]">
                      {phase === "loading" ? "Loading puzzle…" : `Your turn — play as ${puzzle.playerColor === "white" ? "White" : "Black"}`}
                    </p>
                    <p className="mt-1 text-[#4a4038]">
                      {message ?? "Find the best move. Every move is checked by SMC — one wrong move ends the puzzle."}
                    </p>
                    <p className="mt-3 text-[13px] font-semibold text-[#7a6e62]">
                      Move {Math.min(ply + 1, puzzle.totalPlayerMoves)} of {puzzle.totalPlayerMoves}
                    </p>
                  </div>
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

                {(phase === "solved" || phase === "failed") && (
                  <div className="mt-5 flex flex-wrap gap-3">
                    <button type="button" onClick={() => loadPuzzle(level)} className="smc-btn-gold flex items-center gap-2 px-5 py-2.5">
                      Next puzzle <ArrowRight className="h-4 w-4" />
                    </button>
                    {phase === "failed" && solution && solution.length > 0 && (
                      <button
                        type="button"
                        onClick={showSolution}
                        className="flex items-center gap-2 rounded-full border border-[#1a1714]/60 bg-white px-5 py-2.5 font-semibold text-[#1a1714] hover:bg-[#f8f1e6]"
                      >
                        <Eye className="h-4 w-4" /> View solution
                      </button>
                    )}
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

          <div className="smc-card p-5 text-sm text-[#4a4038] sm:p-6">
            <p className="mb-2 font-bold text-[#1a1714]">Tips</p>
            <ul className="list-disc space-y-1 pl-5">
              <li>The opponent moves first — then it&apos;s your turn.</li>
              <li>Look for checks, captures and threats.</li>
              <li>Pawns promote to a queen automatically.</li>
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
      <div className="flex flex-wrap gap-2">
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
            {/* Top 10 */}
            <div className="smc-card overflow-x-auto p-5 sm:p-6">
              <h2 className="smc-serif mb-4 text-xl font-bold">Top 10</h2>
              <table className="w-full min-w-[480px] text-sm">
                <thead>
                  <tr className="text-left text-[#7a6e62]">
                    <th className="pb-2 font-semibold">#</th>
                    <th className="pb-2 font-semibold">Student</th>
                    <th className="pb-2 text-right font-semibold">Points</th>
                    <th className="pb-2 text-right font-semibold">Solves</th>
                    <th className="pb-2 text-right font-semibold">Accuracy</th>
                  </tr>
                </thead>
                <tbody>
                  {data.top.map((r) => (
                    <tr key={r.studentProfileId} className={`border-t border-[#efe5d7] ${data.me?.studentProfileId === r.studentProfileId ? "bg-[#fbe8c4]/60" : ""}`}>
                      <td className="py-2.5 pl-1 font-bold text-[#a87412]">{r.rank}</td>
                      <td className="py-2.5">
                        <span className="flex items-center gap-3">
                          <Avatar name={r.name} photoUrl={r.photoUrl} size={34} />
                          <span className="font-semibold text-[#1a1714]">{r.name}</span>
                        </span>
                      </td>
                      <td className="py-2.5 text-right font-bold text-[#1a1714]">{formatPoints(r.points)}</td>
                      <td className="py-2.5 text-right">{r.uniqueSolves}</td>
                      <td className="py-2.5 text-right">{r.accuracy}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {data.me && data.me.rank > 10 && (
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
