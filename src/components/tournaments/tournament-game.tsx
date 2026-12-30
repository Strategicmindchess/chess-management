"use client";

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Key } from "chessground/types";
import { Check, Copy, Flag, Handshake, WifiOff, X } from "lucide-react";
import { PuzzleBoard, type PuzzleBoardHandle } from "@/components/puzzles/puzzle-board";
import { BoardThemePicker } from "@/components/chess/board-theme";
import { BoardNav } from "@/components/chess/board-nav";
import { CapturedPieces } from "@/components/chess/pieces";
import { GameLine } from "@/components/tournaments/game-line";
import type { GameView } from "@/lib/tournaments/service";

type Side = "white" | "black";
const other = (s: Side): Side => (s === "white" ? "black" : "white");
const toMove = (plies: number): Side => (plies % 2 === 0 ? "white" : "black");

const REASONS: Record<string, string> = {
  checkmate: "Checkmate",
  resign: "Resignation",
  timeout: "Time out",
  stalemate: "Stalemate",
  agreement: "Draw agreed",
  insufficient: "Insufficient material",
  repetition: "Threefold repetition",
  fifty: "50-move rule",
  noshow: "Didn't move in time",
  admin: "Set by the academy",
};

export function resultText(result: string | null, reason: string | null) {
  const why = reason ? REASONS[reason] ?? reason : "";
  if (result === "1-0") return { title: "White wins", why };
  if (result === "0-1") return { title: "Black wins", why };
  if (result === "1/2-1/2") return { title: "Draw", why };
  return { title: "Game over", why };
}

export function fmtClock(ms: number, tenths = true) {
  const t = Math.max(0, ms);
  const m = Math.floor(t / 60000);
  const s = Math.floor((t % 60000) / 1000);
  if (tenths && t < 10_000) return `${m}:${String(s).padStart(2, "0")}.${Math.floor((t % 1000) / 100)}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** A move we made that the server hasn't confirmed yet. */
type Pending = { uci: string; ply: number; at: number };
/** What the server last told us, when (performance.now()), and our move on top of it. */
type State = { view: GameView; at: number; pending: Pending | null };

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Keeps one game in step with the server.
 *
 * A move you make stays on the board from the moment you make it: it is drawn
 * on top of whatever the server last said until the server confirms it (or
 * says it isn't possible). An answer that was already on its way can
 * therefore never put the piece back. If the connection drops, the move is
 * sent again by itself; the server plays it only once.
 */
function useLiveGame(gameId: string) {
  const [st, setSt] = useState<State | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const ref = useRef<State | null>(null);
  const alive = useRef(true);
  const heard = useRef(0);

  const put = useCallback((s: State) => {
    ref.current = s;
    setSt(s);
  }, []);

  const accept = useCallback(
    (v: GameView, force = false) => {
      const cur = ref.current;
      if (cur && !force && v.version < cur.view.version) return; // older than what we show
      let pending = cur?.pending ?? null;
      // Over, or the server has a move at that place (ours): nothing is waiting any more.
      if (pending && (v.status !== "PLAYING" || v.moves.length !== pending.ply)) pending = null;
      put({ view: v, at: performance.now(), pending });
    },
    [put],
  );

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/tournaments/games/${gameId}`, { cache: "no-store" });
      if (r.redirected || !r.headers.get("content-type")?.includes("json")) throw new Error("Please log in again.");
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Could not load the game.");
      if (alive.current) accept(j);
      setError((e) => (e && e.startsWith("Could not") ? null : e));
    } catch (e) {
      // With a game on screen the live connection keeps trying; only say so when there is nothing to show.
      if (!ref.current) setError(e instanceof Error && !(e instanceof TypeError) ? e.message : "Could not load the game. Check your internet.");
    }
  }, [gameId, accept]);

  // The live connection: every change arrives with the full new state.
  useEffect(() => {
    alive.current = true;
    let es: EventSource | null = null;
    const connect = () => {
      es?.close();
      heard.current = performance.now();
      es = new EventSource(`/api/tournaments/games/${gameId}/stream`);
      const ok = () => {
        heard.current = performance.now();
        setOffline(false);
      };
      es.onopen = ok;
      es.addEventListener("ping", ok);
      es.onmessage = (e) => {
        ok();
        try {
          const { v, g, force } = JSON.parse(e.data) as { v: number; g?: Omit<GameView, "side"> & { side?: Side | null }; force?: boolean };
          const cur = ref.current;
          if (g && (g.side !== undefined || cur)) accept({ ...g, side: g.side !== undefined ? g.side : cur!.view.side }, force);
          else if (!cur || v > cur.view.version) void load();
        } catch {
          /* ignore */
        }
      };
    };
    const first = setTimeout(() => {
      void load();
      connect();
    }, 0);
    const watchdog = setInterval(() => {
      const quiet = performance.now() - heard.current;
      if (ref.current?.view.status !== "PLAYING") return;
      if (quiet > 7000) setOffline(true);
      // The server speaks every 5 seconds; silence means the connection is dead even if the browser hasn't noticed.
      if (quiet > 12_000) connect();
    }, 2000);
    const poll = setInterval(() => {
      if (ref.current?.view.status === "PLAYING") void load();
    }, 8000);
    // Back from another app or another tab, or the internet is back: catch up at once.
    const back = () => {
      if (document.visibilityState !== "visible") return;
      void load();
      if (!es || es.readyState === EventSource.CLOSED || performance.now() - heard.current > 7000) connect();
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("online", back);
    return () => {
      alive.current = false;
      clearTimeout(first);
      clearInterval(watchdog);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("online", back);
      es?.close();
    };
  }, [gameId, accept, load]);

  const send = useCallback(
    async (body: Record<string, string | number>) => {
      const stop = new AbortController();
      const timer = setTimeout(() => stop.abort(), 7000);
      try {
        const r = await fetch(`/api/tournaments/games/${gameId}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: stop.signal,
        });
        if (r.redirected || !r.headers.get("content-type")?.includes("json")) return { lost: true as const };
        const j = (await r.json()) as { state?: GameView; error?: string | null };
        if (j.state && alive.current) accept(j.state);
        return { lost: r.status >= 500, error: j.error ?? null };
      } catch {
        return { lost: true as const };
      } finally {
        clearTimeout(timer);
      }
    },
    [gameId, accept],
  );

  /** Send our move until the server has it, or says no. */
  const deliver = useCallback(
    async (p: Pending) => {
      const waiting = () => alive.current && ref.current?.pending === p;
      for (let i = 0; waiting(); i++) {
        const r = await send({ action: "move", uci: p.uci, ply: p.ply });
        if (!waiting()) {
          setError(null);
          return;
        }
        if (!r.lost) {
          // Refused: put the real position back and say why.
          put({ ...ref.current!, pending: null });
          setError(r.error ?? null);
          return;
        }
        setError("Weak connection — sending your move again…");
        await wait(Math.min(300 * 2 ** i, 2500));
      }
      setError(null);
    },
    [send, put],
  );

  const play = useCallback(
    (uci: string) => {
      const cur = ref.current;
      if (!cur || cur.pending || cur.view.status !== "PLAYING" || !cur.view.side) return false;
      if (toMove(cur.view.moves.length) !== cur.view.side) return false;
      const p: Pending = { uci, ply: cur.view.moves.length, at: performance.now() };
      put({ ...cur, pending: p });
      void deliver(p);
      return true;
    },
    [put, deliver],
  );

  const command = useCallback(
    async (action: "resign" | "draw-offer" | "draw-decline" | "flag") => {
      const r = await send({ action });
      if (action === "flag") return;
      setError(r.lost ? "Connection problem — please try again." : (r.error ?? null));
    },
    [send],
  );

  return { st, ref, error, offline, play, command };
}

/** Both clocks as they should run on screen, including the move we just made. */
function clocksOf(st: State) {
  const { view: v, pending: p } = st;
  const base = {
    white: { ms: v.whiteMs, running: v.running === "white" },
    black: { ms: v.blackMs, running: v.running === "black" },
    at: st.at,
    firstMs: v.firstMoveMs,
  };
  if (!p) return base;
  const me = toMove(p.ply);
  const spent = v.running === me ? Math.max(0, p.at - st.at) : 0;
  const mine = Math.max(0, base[me].ms - spent) + (p.ply >= 2 ? v.incrementMs : 0);
  return {
    ...base,
    [me]: { ms: mine, running: false },
    [other(me)]: { ms: base[other(me)].ms, running: p.ply + 1 >= 2 },
    at: p.at,
    firstMs: p.ply + 1 < 2 ? v.firstMoveTotalMs : null,
  } as typeof base;
}

/** Counts down by itself, so the board isn't redrawn ten times a second. */
function useCountdown(ms: number, at: number, running: boolean, onZero: () => void) {
  const [now, setNow] = useState(at);
  useEffect(() => {
    if (!running) return;
    const tick = () => setNow(performance.now());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 100);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [running, at, ms]);
  const left = running ? ms - Math.max(0, now - at) : ms;
  const out = running && left <= 0;
  useEffect(() => {
    if (!out) return;
    onZero();
    const t = setInterval(onZero, 1500);
    return () => clearInterval(t);
  }, [out, onZero]);
  return left;
}

const Clock = memo(function Clock({ side, ms, at, running, onZero }: { side: Side; ms: number; at: number; running: boolean; onZero: () => void }) {
  const left = useCountdown(ms, at, running, onZero);
  return (
    <span
      data-testid={`clock-${side}`}
      className={`min-w-[92px] rounded-lg px-3 py-1.5 text-right font-mono text-2xl font-bold tabular-nums ${
        running ? (left < 20_000 ? "bg-[#b3261e] text-white" : "bg-[#3a2210] text-white") : "bg-[#efe5d7] text-[#4a4038]"
      }`}
    >
      {fmtClock(left)}
    </span>
  );
});

const FirstMove = memo(function FirstMove({ ms, at, onZero }: { ms: number; at: number; onZero: () => void }) {
  const left = useCountdown(ms, at, true, onZero);
  return (
    <span className="whitespace-nowrap rounded-full bg-[#fbe8c4] px-2 py-1 text-xs font-semibold text-[#7a4a12]" data-testid="first-move">
      Move in {Math.max(0, Math.ceil(left / 1000))}s
    </span>
  );
});

/** "+12" in green, "−8" in red: what a game did to a rating. */
export function RatingChange({ diff, className = "" }: { diff: number | null; className?: string }) {
  if (diff === null) return null;
  return (
    <span className={`font-bold ${diff > 0 ? "text-[#3d7a1e]" : diff < 0 ? "text-[#b3261e]" : "text-[#9a8f84]"} ${className}`} data-testid="rating-change">
      {diff > 0 ? `+${diff}` : diff < 0 ? `−${-diff}` : "±0"}
    </span>
  );
}

const Moves = memo(function Moves({ san, shown, follow, onPick }: { san: string[]; shown: number; follow: boolean; onPick: ((ply: number) => void) | null }) {
  const box = useRef<HTMLDivElement>(null);
  // Keep the newest move in sight (scrolls only the list, never the page).
  useEffect(() => {
    if (follow && box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [san.length, follow]);
  const rows: number[] = [];
  for (let i = 0; i < san.length; i += 2) rows.push(i);
  const cell = (i: number) =>
    san[i] === undefined ? null : onPick ? (
      <button type="button" onClick={() => onPick(i + 1)} className={`rounded px-1.5 ${shown === i + 1 ? "bg-[#3a2210] text-white" : "hover:bg-[#fbe8c4]"}`}>
        {san[i]}
      </button>
    ) : (
      san[i]
    );
  return (
    <div ref={box} className="max-h-[260px] overflow-y-auto overscroll-contain text-sm" data-testid="moves">
      {rows.length === 0 ? (
        <p className="text-[#7a6e62]">White moves first. Clocks start after both first moves.</p>
      ) : (
        <table className="w-full">
          <tbody>
            {rows.map((i, r) => (
              <tr key={i} className={r % 2 ? "bg-[#f7f0e5]" : ""}>
                <td className="w-8 px-1 text-[#7a6e62]">{r + 1}.</td>
                <td className="px-1 font-semibold">{cell(i)}</td>
                <td className="px-1 font-semibold">{cell(i + 1)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
});

/**
 * One tournament game on the SMC board. The server keeps the clocks; this
 * screen counts down between updates and asks the server to check the flag
 * when a clock reaches zero. Moves you make while your opponent is thinking
 * are premoves: they play the moment it is your turn. A finished game can be
 * played through move by move.
 */
export const TournamentGame = memo(function TournamentGame({
  gameId,
  onFinished,
  onPlayer,
}: {
  gameId: string;
  onFinished?: () => void;
  /** A player's name was clicked. */
  onPlayer?: (playerId: string) => void;
}) {
  const { st, ref, error, offline, play, command } = useLiveGame(gameId);
  const [line] = useState(() => new GameLine());
  const [promo, setPromo] = useState<{ from: Key; to: Key } | null>(null);
  const [copied, setCopied] = useState(false);
  /** The board was turned round with Flip: the players swap places with it. */
  const [flipped, setFlipped] = useState(false);
  /** Looking back: how many moves are shown, and how many there were then (null = the latest position). */
  const [look, setLook] = useState<{ ply: number; total: number } | null>(null);
  /** Bumped to draw the real position again (a promotion was cancelled). */
  const [redraw, setRedraw] = useState(0);
  const board = useRef<PuzzleBoardHandle>(null);
  const applying = useRef(false);
  const finishedOnce = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const scrolled = useRef(false);

  const view = st?.view ?? null;
  const status = view?.status;
  const side = view?.side ?? null;
  const playing = status === "PLAYING";

  const allMoves = useMemo(() => (view ? (st!.pending ? [...view.moves, st!.pending.uci] : view.moves) : []), [view, st]);
  const lineKey = allMoves.join(" ");
  const turn = toMove(allMoves.length);
  const myTurn = playing && side === turn;
  const total = allMoves.length;
  // A player who looks back during their own game returns to it as soon as a move is played.
  const shownPly = !look || (side && look.total !== total) ? total : Math.min(look.ply, total);
  const lookingBack = playing && shownPly < total;
  const goTo = useCallback((n: number) => setLook(n >= total ? null : { ply: Math.max(0, n), total }), [total]);

  // Only changes with the moves themselves: clock updates don't touch the board.
  const now = useMemo(() => {
    const moves = lineKey ? lineKey.split(" ") : [];
    const full = line.look(moves, myTurn);
    if (shownPly === moves.length) return { ...full, last: moves[moves.length - 1] };
    return { ...line.look(moves.slice(0, shownPly), false), san: full.san, last: moves[shownPly - 1] as string | undefined };
  }, [line, lineKey, myTurn, shownPly]);

  // Bring the whole game (both clocks and the board) into view once it opens.
  const ready = !!view;
  useEffect(() => {
    if (!ready || scrolled.current || !root.current) return;
    scrolled.current = true;
    root.current.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [ready]);

  useEffect(() => {
    if (status === "FINISHED" && !finishedOnce.current) {
      finishedOnce.current = true;
      onFinished?.();
    }
  }, [status, onFinished]);

  useEffect(() => {
    if (!ready) return;
    const shownTurn = toMove(shownPly);
    applying.current = true;
    board.current?.set({
      fen: now.fen,
      orientation: side ?? "white",
      turnColor: shownTurn,
      movableColor: myTurn && !lookingBack ? side! : undefined,
      premoveColor: playing && side && !myTurn && !lookingBack ? side : undefined,
      dests: now.dests,
      lastMove: now.last ? [now.last.slice(0, 2) as Key, now.last.slice(2, 4) as Key] : undefined,
      check: now.check,
    });
    applying.current = false;
  }, [ready, now, side, playing, myTurn, shownPly, lookingBack, redraw]);

  const onMove = useCallback(
    (from: Key, to: Key, premove?: boolean) => {
      const cur = ref.current;
      const back = () => setRedraw((n) => n + 1);
      if (!cur || cur.pending) return back();
      const piece = line.pieceAt(cur.view.moves, from);
      if (piece?.type === "p" && (to[1] === "8" || to[1] === "1")) {
        // A premove promotes to a queen; otherwise ask.
        if (premove || applying.current) {
          if (!play(`${from}${to}q`)) back();
        } else setPromo({ from, to });
        return;
      }
      if (!play(`${from}${to}`)) back();
    },
    [ref, line, play],
  );

  const flag = useCallback(() => void command("flag"), [command]);

  // ← and → step through the moves, in a game being played and in a finished one.
  useEffect(() => {
    if (!status) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      if (e.key === "ArrowLeft") goTo(shownPly - 1);
      else if (e.key === "ArrowRight") goTo(shownPly + 1);
      else return;
      setPromo(null);
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [status, shownPly, goTo]);

  if (!view || !st) {
    return <div className="smc-card p-6 text-sm text-[#7a6e62]">{error ?? "Loading the game…"}</div>;
  }

  const bottom: Side = flipped ? other(side ?? "white") : (side ?? "white");
  const top = other(bottom);
  const res = resultText(view.result, view.endReason);
  const drawFromOpponent = !!side && view.drawOffer === other(side);
  const myOffer = !!side && view.drawOffer === side;
  const clocks = clocksOf(st);

  const playerBar = (s: Side) => {
    const p = view[s];
    const c = clocks[s];
    return (
      <div key={s} className="flex items-center justify-between gap-3" data-testid={`bar-${s}`}>
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-2 leading-tight">
            <span className={`h-3 w-3 shrink-0 rounded-full border border-[#8a7a68] ${s === "white" ? "bg-white" : "bg-[#1a1714]"}`} />
            {onPlayer ? (
              <button type="button" onClick={() => onPlayer(p.id)} className="truncate font-semibold text-[#1a1714] underline-offset-2 hover:underline" title={`${p.name}'s games`}>
                {p.name}
              </button>
            ) : (
              <span className="truncate font-semibold text-[#1a1714]">{p.name}</span>
            )}
            {p.rating > 0 && (
              <span className="shrink-0 text-xs text-[#7a6e62]">
                {p.rating} <RatingChange diff={p.diff} />
              </span>
            )}
            {p.role === "TEACHER" && <span className="shrink-0 rounded-full bg-[#2a1d14] px-2 py-0.5 text-[10px] font-bold uppercase text-white">Coach</span>}
          </div>
          <CapturedPieces side={s} fen={now.fen} />
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {playing && clocks.firstMs !== null && turn === s && <FirstMove ms={clocks.firstMs} at={clocks.at} onZero={flag} />}
          <Clock side={s} ms={c.ms} at={clocks.at} running={playing && c.running} onZero={flag} />
        </div>
      </div>
    );
  };

  const replay = !playing && total > 0;

  return (
    <div ref={root} className="grid scroll-mt-24 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]" data-testid="game" data-version={view.version}>
      {/* Sized so both clocks and the board fit on screen together (header ~90px, two bars ~110px, replay arrows ~50px). */}
      <div className={`mx-auto w-full space-y-2 ${replay ? "max-w-[min(760px,max(260px,calc(100dvh_-_280px)))]" : "max-w-[min(760px,calc(100dvh_-_230px))]"}`}>
        <div className="smc-card px-3 py-1.5">{playerBar(top)}</div>
        <div className="smc-card relative p-1.5 sm:p-2">
          <PuzzleBoard ref={board} onMove={onMove} onFlipped={setFlipped} premoves />
          {lookingBack && (
            <button type="button" onClick={() => setLook(null)} className="absolute left-1/2 top-3 z-20 -translate-x-1/2 whitespace-nowrap rounded-full bg-[#1a1714]/85 px-4 py-1.5 text-xs font-bold text-white shadow-lg hover:bg-[#1a1714]" data-testid="back-to-live">
              Move {shownPly} of {total} · Back to the live game
            </button>
          )}
          {promo && playing && !lookingBack && (
            <div className="absolute inset-0 z-20 flex items-center justify-center bg-black/40" data-testid="promotion">
              <div className="rounded-xl bg-[#fff8ed] p-3 shadow-xl">
                <p className="mb-2 text-center text-sm font-semibold">Promote to</p>
                <div className="flex gap-2">
                  {(["q", "r", "b", "n"] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => {
                        const m = promo;
                        setPromo(null);
                        if (!play(`${m.from}${m.to}${p}`)) setRedraw((n) => n + 1);
                      }}
                      className="h-14 w-14 rounded-lg border border-[#e3d8c9] bg-white text-3xl hover:bg-[#fbe8c4]"
                      aria-label={{ q: "Queen", r: "Rook", b: "Bishop", n: "Knight" }[p]}
                    >
                      {(side === "white" ? { q: "♕", r: "♖", b: "♗", n: "♘" } : { q: "♛", r: "♜", b: "♝", n: "♞" })[p]}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setPromo(null);
                      setRedraw((n) => n + 1);
                    }}
                    className="h-14 w-10 rounded-lg text-[#7a6e62]"
                    aria-label="Cancel"
                  >
                    <X className="mx-auto h-5 w-5" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
        {replay && <BoardNav index={shownPly} total={total} onGo={goTo} />}
        <div className="smc-card px-3 py-1.5">{playerBar(bottom)}</div>
      </div>

      <div className="space-y-3">
        <div className="smc-card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#7a6e62]">
            Round {view.tournament.round} of {view.tournament.rounds} · {view.tournament.timeControl}
          </p>
          {playing ? (
            <p className="mt-1 text-sm font-semibold text-[#1a1714]" data-testid="turn">
              {side ? (myTurn ? "Your move" : "Opponent's move — you can premove") : `${turn === "white" ? "White" : "Black"} to move`}
            </p>
          ) : (
            <div className="mt-1" data-testid="result">
              <p className="smc-serif text-xl font-bold text-[#1a1714]">
                {res.title} {view.result && <span className="text-base text-[#7a6e62]">({view.result === "1/2-1/2" ? "½-½" : view.result})</span>}
              </p>
              <p className="text-sm text-[#7a6e62]">{res.why}</p>
              {side && view[side].diff !== null && (
                <p className="mt-1 text-sm text-[#4a4038]">
                  Your SMC {view.tournament.kind === "BLITZ" ? "Blitz" : "Rapid"} rating: {view[side].rating} → <b>{view[side].rating + view[side].diff!}</b> <RatingChange diff={view[side].diff} />
                </p>
              )}
            </div>
          )}
          {playing && offline && (
            <p className="mt-2 flex items-center gap-1.5 text-sm font-semibold text-[#b3261e]" data-testid="offline">
              <WifiOff className="h-4 w-4" /> Reconnecting… check your internet.
            </p>
          )}
          {error && <p className="mt-2 text-sm text-[#b3261e]">{error}</p>}
        </div>

        {playing && side && (
          <div className="smc-card space-y-2 p-4">
            {drawFromOpponent && (
              <div className="rounded-lg bg-[#fbe8c4] p-3 text-sm" data-testid="draw-offer">
                <p className="font-semibold">Your opponent offers a draw.</p>
                <div className="mt-2 flex gap-2">
                  <button type="button" onClick={() => void command("draw-offer")} className="rounded-full bg-[#3a2210] px-3 py-1.5 text-xs font-semibold text-white">
                    Accept
                  </button>
                  <button type="button" onClick={() => void command("draw-decline")} className="smc-control rounded-full px-3 py-1.5 text-xs font-semibold">
                    Decline
                  </button>
                </div>
              </div>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                disabled={myOffer || view.moves.length < 2}
                onClick={() => void command("draw-offer")}
                className="smc-control flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-2 text-sm font-semibold disabled:opacity-50"
              >
                <Handshake className="h-4 w-4" /> {myOffer ? "Draw offered" : "Offer draw"}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (window.confirm("Resign this game?")) void command("resign");
                }}
                className="smc-control flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-2 text-sm font-semibold text-[#b3261e]"
              >
                <Flag className="h-4 w-4" /> Resign
              </button>
            </div>
          </div>
        )}

        <div className="smc-card p-4">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[#7a6e62]">Moves</p>
          <Moves san={now.san} shown={shownPly} follow={playing && !lookingBack} onPick={goTo} />
          {playing && total > 0 && <BoardNav index={shownPly} total={total} onGo={goTo} className="mt-3" />}
          {view.pgn && (
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(view.pgn!).then(() => {
                  setCopied(true);
                  setTimeout(() => setCopied(false), 1500);
                });
              }}
              className="smc-control mt-3 flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} {copied ? "Copied" : "Copy PGN"}
            </button>
          )}
        </div>
        <BoardThemePicker />
      </div>
    </div>
  );
});
