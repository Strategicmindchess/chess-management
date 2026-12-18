"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Chess } from "chess.js";
import type { Key } from "chessground/types";
import { CheckCircle2, Flag, Loader2, Play, Puzzle, Timer, XCircle, Zap } from "lucide-react";
import { PuzzleBoard, type PuzzleBoardHandle } from "@/components/puzzles/puzzle-board";
import { BoardThemePicker } from "@/components/chess/board-theme";
import { challengeMoveAction, createChallengeAction, endChallengeAction, nextRoyaleRoundAction } from "@/actions/classroom-actions";
import { Btn, Card, Chip, IdleBoard, Notice, destsOf, inputCls, mmss, tryMove, turnColor, uciParts, useCountdown, type Refresh, type State } from "./ui";

type P = NonNullable<State["puzzles"]>;

export function PuzzlesPanel({ state, refresh }: { state: State; refresh: Refresh }) {
  const p = state.puzzles;
  const manage = state.viewer.canManage;
  const [creating, setCreating] = useState(false);
  if (!p || (manage && creating)) {
    return manage ? (
      <CreateChallenge state={state} onDone={() => { setCreating(false); refresh(); }} onCancel={p ? () => setCreating(false) : undefined} />
    ) : (
      <IdleBoard icon={<Zap className="h-10 w-10" />} title="No puzzle challenge yet" text="When your coach starts a Puzzle Racer or Puzzle Royale, it appears here for everyone at the same moment." />
    );
  }
  return (
    <div className="space-y-4">
      <div className="space-y-4">
        {/* Your own board comes first, so it fits on screen without scrolling; the coach can race too. */}
        {(!manage || (p.participant && p.status === "RUNNING")) && <PlayerRun state={state} p={p} refresh={refresh} />}
        <ChallengeHeader state={state} p={p} refresh={refresh} onNew={() => setCreating(true)} />
        {p.roundPairings && (
          <Card title={`Round ${p.currentRound} pairings`}>
            <ul className="grid gap-1.5 text-[14px] sm:grid-cols-2">
              {p.roundPairings.map((x, i) => (
                <li key={i} className="rounded-xl bg-[#f8f1e6] px-3 py-2 font-semibold text-[#1a1714]">
                  {x.a} <span className="text-[#7a6e62]">{x.b ? "vs" : ""}</span> {x.b ?? <span className="text-[#7a6e62]">— bye</span>}
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
      {/* Rankings sit under the boards, so the boards get the full width. */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Card title={p.mode === "ROYALE" ? `Round ${p.currentRound} race` : "Live ranking"}>
          {p.ranking.length === 0 ? (
            <p className="text-[14px] text-[#7a6e62]">No one has finished a puzzle yet.</p>
          ) : (
            <table className="w-full text-[14px]">
              <thead>
                <tr className="text-left text-[12px] text-[#7a6e62]">
                  <th className="py-1 pr-2">#</th><th className="py-1">Player</th><th className="py-1 text-right">Solved</th><th className="py-1 pl-2 text-right">Time</th>
                </tr>
              </thead>
              <tbody>
                {p.ranking.map((r) => (
                  <tr key={r.studentProfileId} className={`border-t border-[#efe5d7] ${r.studentProfileId === p.meKey ? "bg-[#fbe8c4]/50" : ""}`}>
                    <td className="py-2 pr-2 font-bold text-[#7a6e62]">{r.rank}</td>
                    <td className="py-2 font-semibold text-[#1a1714]">{r.name}</td>
                    <td className="py-2 text-right font-bold text-[#1a1714]">
                      {r.solved}/{p.count} <span className="text-[12px] font-semibold text-[#7a6e62]">({Math.round(r.accuracy * 100)}%)</span>
                    </td>
                    <td className="py-2 pl-2 text-right text-[#4a4038]">{r.timeMs !== null ? mmss(Math.round(r.timeMs / 1000)) : r.finished ? "—" : "…"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="mt-2 text-[11px] text-[#7a6e62]">Ranked by accuracy first, then by finishing time.</p>
        </Card>
        {p.royale && (
          <Card title="Royale standings">
            <table className="w-full text-[14px]">
              <tbody>
                {p.royale.map((r) => (
                  <tr key={r.studentProfileId} className={`border-t border-[#efe5d7] first:border-0 ${r.studentProfileId === p.meKey ? "bg-[#fbe8c4]/50" : ""}`}>
                    <td className="py-2 pr-2 font-bold text-[#7a6e62]">{r.rank}</td>
                    <td className="py-2 font-semibold text-[#1a1714]">{r.name}</td>
                    <td className="py-2 text-right font-bold text-[#1a1714]">{r.points} pts</td>
                    <td className="py-2 pl-2 text-right text-[12px] text-[#7a6e62]">{r.solved} solved</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-[11px] text-[#7a6e62]">Each round: beat your pairing (more solved, then faster) for 1 point, ½ for a tie, 1 for a bye. Counted once a round is over.</p>
          </Card>
        )}
      </div>
    </div>
  );
}

function ChallengeHeader({ state, p, refresh, onNew }: { state: State; p: P; refresh: Refresh; onNew: () => void }) {
  const left = useCountdown(p.status === "RUNNING" ? p.roundEndsAt : null, state.serverNow);
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const manage = state.viewer.canManage;
  const run = (fn: () => Promise<{ ok: boolean; error?: string }>) =>
    start(async () => {
      const res = await fn();
      setErr(res.ok ? null : res.error ?? "Failed.");
      refresh();
    });
  return (
    <Card
      title={p.mode === "RACER" ? "Puzzle Racer" : `Puzzle Royale · round ${p.currentRound} of ${p.rounds}`}
      icon={p.mode === "RACER" ? <Zap className="h-5 w-5 text-[#c8892a]" /> : <Puzzle className="h-5 w-5 text-[#c8892a]" />}
      right={
        p.status === "RUNNING" ? (
          <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[15px] font-bold tabular-nums ${left <= 15 ? "bg-[#fdecea] text-[#a1281b]" : "bg-[#f3ece2] text-[#1a1714]"}`}>
            <Timer className="h-4 w-4" /> {left > 0 ? mmss(left) : "Time's up"}
          </span>
        ) : (
          <Chip>Finished</Chip>
        )
      }
    >
      <div className="flex flex-wrap gap-2">
        <Chip tone="gold">{p.level}</Chip>
        {p.theme && <Chip>{p.theme}</Chip>}
        <Chip>{p.count} puzzles{p.mode === "ROYALE" ? " per round" : ""}</Chip>
        <Chip>{mmss(p.timeLimitSec)} {p.mode === "ROYALE" ? "per round" : ""}</Chip>
      </div>
      {manage && (
        <div className="mt-3 flex flex-wrap gap-2 border-t border-[#efe5d7] pt-3">
          {p.status === "RUNNING" && p.mode === "ROYALE" && p.currentRound < p.rounds && (
            <Btn tone="gold" disabled={pending} onClick={() => run(() => nextRoyaleRoundAction(state.session.id, p.id))}>
              Start round {p.currentRound + 1}
            </Btn>
          )}
          {p.status === "RUNNING" && (
            <Btn tone={p.mode === "RACER" || p.currentRound >= p.rounds ? "gold" : "outline"} disabled={pending} onClick={() => run(() => endChallengeAction(state.session.id, p.id))}>
              <Flag className="h-4 w-4" /> End challenge
            </Btn>
          )}
          {p.status === "FINISHED" && state.session.status === "OPEN" && <Btn tone="gold" onClick={onNew}>New challenge</Btn>}
        </div>
      )}
      {err && <p className="mt-2 text-[13px] font-medium text-[#a1281b]">{err}</p>}
    </Card>
  );
}

function PlayerRun({ state, p, refresh }: { state: State; p: P; refresh: Refresh }) {
  const cur = p.current;
  const board = useRef<PuzzleBoardHandle>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const game = useRef<Chess | null>(null);
  const busy = useRef(false);
  const [flash, setFlash] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const [localPly, setLocalPly] = useState(0);
  const key = cur ? `${p.id}:${p.currentRound}:${cur.index}` : null;
  const left = useCountdown(p.status === "RUNNING" ? p.roundEndsAt : null, state.serverNow);
  const timeUp = p.status !== "RUNNING" || left <= 0;

  const draw = (last?: string) => {
    const c = game.current;
    if (!c || !cur) return;
    board.current?.set({
      fen: c.fen(),
      orientation: cur.playerColor,
      turnColor: turnColor(c),
      movableColor: timeUp || turnColor(c) !== cur.playerColor ? undefined : cur.playerColor,
      dests: destsOf(c),
      lastMove: last ? [last.slice(0, 2) as Key, last.slice(2, 4) as Key] : undefined,
      check: c.inCheck(),
    });
  };

  // A new puzzle: replay the setup (and any solved part) on the board.
  useEffect(() => {
    if (!cur) return;
    const c = new Chess(cur.fen);
    for (const m of cur.shownMoves) c.move(uciParts(m));
    game.current = c;
    setLocalPly(cur.ply);
    draw(cur.shownMoves[cur.shownMoves.length - 1]);
    // Keep the board on screen during the race (phones especially).
    const r = wrap.current?.getBoundingClientRect();
    if (r && (r.top < 0 || r.bottom > window.innerHeight)) wrap.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => draw(), [timeUp]); // eslint-disable-line react-hooks/exhaustive-deps

  const onMove = async (from: Key, to: Key) => {
    const c = game.current;
    if (!c || !cur || busy.current || timeUp) return;
    const uci = tryMove(c, from, to);
    if (!uci) return draw();
    busy.current = true;
    draw(uci);
    const res = await challengeMoveAction(state.session.id, p.id, cur.index, localPly, uci);
    busy.current = false;
    if (!res.ok) {
      setFlash({ tone: "bad", text: res.error });
      return refresh();
    }
    const r = res.data;
    if (r.result === "correct" && r.reply) {
      c.move(uciParts(r.reply));
      setLocalPly((n) => n + 1);
      setTimeout(() => draw(r.reply!), 150);
      setFlash({ tone: "good", text: "Correct — keep going!" });
    } else if (r.result === "solved") {
      setFlash({ tone: "good", text: "Solved! Next puzzle…" });
      refresh();
    } else if (r.result === "wrong") {
      setFlash({ tone: "bad", text: "Not quite — on to the next one." });
      refresh();
    } else {
      refresh();
    }
  };

  if (!p.participant) {
    return <Notice tone="info">{state.viewer.canManage ? "You're not racing in this Puzzle Royale — follow the standings here." : <>This Puzzle Royale started before you joined — follow the standings, and you&apos;ll be in the next one.</>}</Notice>;
  }
  if (!cur) {
    return (
      <Notice tone={p.mine?.finished ? "good" : "info"}>
        {p.mine?.finished
          ? `All done — you solved ${p.mine.solved} of ${p.count}. Waiting for the others…`
          : p.status === "RUNNING" ? "Loading your puzzle…" : "This challenge is over. Well played!"}
      </Notice>
    );
  }
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(280px,1fr)_minmax(200px,260px)] md:items-start">
      {/* Fits the screen with the classroom header, so the race needs no scrolling. */}
      <div ref={wrap} className="smc-card smc-board-fit scroll-mt-2 !rounded-[22px] p-2 [--board-chrome:310px] [--board-max:600px] sm:p-3">
        <PuzzleBoard ref={board} onMove={onMove} />
      </div>
      <div className="space-y-3">
        <Card>
          <p className="text-[13px] font-semibold text-[#7a6e62]">Puzzle {cur.index + 1} of {p.count}</p>
          <p className="text-[18px] font-bold text-[#1a1714]">{cur.playerColor === "white" ? "White" : "Black"} to move · find the best move</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Chip tone="green"><CheckCircle2 className="h-3.5 w-3.5" /> {p.mine?.solved ?? 0} solved</Chip>
            <Chip tone="red"><XCircle className="h-3.5 w-3.5" /> {(p.mine?.attempted ?? 0) - (p.mine?.solved ?? 0)} missed</Chip>
            <Chip>Rating {cur.rating}</Chip>
          </div>
          {p.myPairing && (
            <p className="mt-2 text-[13px] text-[#4a4038]">
              {p.myPairing.opponent ? <>This round you&apos;re racing <b>{p.myPairing.opponent}</b>.</> : "You have a bye this round (counts as a win) — solve for practice!"}
            </p>
          )}
        </Card>
        {flash && <Notice tone={flash.tone}>{flash.text}</Notice>}
        {timeUp && <Notice tone="info">Time&apos;s up!</Notice>}
        <BoardThemePicker />
      </div>
    </div>
  );
}

function CreateChallenge({ state, onDone, onCancel }: { state: State; onDone: () => void; onCancel?: () => void }) {
  const [mode, setMode] = useState<"RACER" | "ROYALE">("RACER");
  const [theme, setTheme] = useState("");
  const [level, setLevel] = useState<string>(state.levels.find((l) => l.key === "EASY")?.key ?? state.levels[0]?.key ?? "");
  const [count, setCount] = useState(10);
  const [minutes, setMinutes] = useState(5);
  const [rounds, setRounds] = useState(3);
  const [coachPlays, setCoachPlays] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Card title="Start a puzzle challenge" icon={<Zap className="h-5 w-5 text-[#c8892a]" />}>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2 flex gap-2">
          {(["RACER", "ROYALE"] as const).map((m) => (
            <button key={m} type="button" onClick={() => setMode(m)} className={`flex-1 rounded-xl border px-3 py-2 text-left ${mode === m ? "border-[#e0a43a] bg-[#fbe8c4]" : "border-[#efe5d7] bg-white"}`}>
              <p className="text-[15px] font-bold text-[#1a1714]">{m === "RACER" ? "Puzzle Racer" : "Puzzle Royale"}</p>
              <p className="text-[12px] text-[#7a6e62]">{m === "RACER" ? "Everyone races the same set against the clock." : "Swiss rounds: race your pairing each round."}</p>
            </button>
          ))}
        </div>
        <label className="text-[13px] font-semibold text-[#4a4038]">
          Theme
          <select value={theme} onChange={(e) => setTheme(e.target.value)} className={`${inputCls} mt-1`}>
            <option value="">Any theme</option>
            {state.themes.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
          </select>
        </label>
        <label className="text-[13px] font-semibold text-[#4a4038]">
          Difficulty
          <select value={level} onChange={(e) => setLevel(e.target.value)} className={`${inputCls} mt-1`}>
            {state.levels.map((l) => <option key={l.key} value={l.key}>{l.label}</option>)}
          </select>
        </label>
        <label className="text-[13px] font-semibold text-[#4a4038]">
          Puzzles{mode === "ROYALE" ? " per round" : ""}
          <input type="number" min={3} max={20} value={count} onChange={(e) => setCount(Number(e.target.value))} className={`${inputCls} mt-1`} />
        </label>
        <label className="text-[13px] font-semibold text-[#4a4038]">
          Minutes{mode === "ROYALE" ? " per round" : ""}
          <input type="number" min={1} max={20} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} className={`${inputCls} mt-1`} />
        </label>
        {mode === "ROYALE" && (
          <label className="text-[13px] font-semibold text-[#4a4038]">
            Rounds
            <input type="number" min={2} max={5} value={rounds} onChange={(e) => setRounds(Number(e.target.value))} className={`${inputCls} mt-1`} />
          </label>
        )}
      </div>
      {mode === "ROYALE" ? (
        <>
          <p className="mt-2 text-[12px] text-[#7a6e62]">Everyone connected to the classroom now ({state.connected.students}) takes part.</p>
          <label className="mt-2 flex items-center gap-2 text-[14px] font-semibold text-[#1a1714]">
            <input type="checkbox" checked={coachPlays} onChange={(e) => setCoachPlays(e.target.checked)} className="h-4 w-4 accent-[#c8892a]" />
            I&apos;ll race too
          </label>
        </>
      ) : (
        <p className="mt-2 text-[12px] text-[#7a6e62]">Everyone in the classroom races, and you can solve along on your own board.</p>
      )}
      {err && <p className="mt-3 text-[13px] font-medium text-[#a1281b]">{err}</p>}
      <div className="mt-4 flex gap-2">
        <Btn
          tone="gold"
          disabled={pending || state.session.status !== "OPEN"}
          onClick={() =>
            start(async () => {
              setErr(null);
              const res = await createChallengeAction(state.session.id, { mode, theme: theme || null, level, count, timeLimitSec: minutes * 60, rounds, coachPlays });
              if (!res.ok) return setErr(res.error);
              onDone();
            })
          }
        >
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />} Start now
        </Btn>
        {onCancel && <Btn tone="ghost" onClick={onCancel}>Cancel</Btn>}
      </div>
    </Card>
  );
}
