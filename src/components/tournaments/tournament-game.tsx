"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Chess, type Square } from "chess.js";
import type { Key } from "chessground/types";
import { Flag, Handshake, Copy, Check, X } from "lucide-react";
import { PuzzleBoard, type PuzzleBoardHandle } from "@/components/puzzles/puzzle-board";
import { BoardThemePicker } from "@/components/chess/board-theme";
import type { GameView } from "@/lib/tournaments/service";

type Side = "white" | "black";
const other = (s: Side): Side => (s === "white" ? "black" : "white");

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

function fmtClock(ms: number) {
  const t = Math.max(0, ms);
  const m = Math.floor(t / 60000);
  const s = Math.floor((t % 60000) / 1000);
  if (t < 10_000) return `${m}:${String(s).padStart(2, "0")}.${Math.floor((t % 1000) / 100)}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * One tournament game on the SMC board. The server keeps the clocks; this
 * screen counts down between updates and asks the server to check the flag
 * when a clock reaches zero. Moves you make while your opponent is thinking
 * are premoves: they play the moment it is your turn.
 */
export function TournamentGame({ gameId, onFinished }: { gameId: string; onFinished?: () => void }) {
  const [view, setView] = useState<GameView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [promo, setPromo] = useState<{ from: Key; to: Key } | null>(null);
  const [copied, setCopied] = useState(false);
  // When the shown state arrived, and "now", both from performance.now().
  const [recvAt, setRecvAt] = useState(0);
  const [clockNow, setClockNow] = useState(0);
  const board = useRef<PuzzleBoardHandle>(null);
  const viewRef = useRef<GameView | null>(null);
  const receivedAt = useRef(0);
  const applying = useRef(false);
  const sending = useRef(false);
  const lastFlagCall = useRef(0);
  const finishedOnce = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const scrolled = useRef(false);

  const accept = useCallback((v: GameView) => {
    const cur = viewRef.current;
    if (cur && cur.id === v.id && v.version < cur.version) return; // older than what we show
    viewRef.current = v;
    receivedAt.current = performance.now();
    setRecvAt(receivedAt.current);
    setClockNow(receivedAt.current);
    setView(v);
  }, []);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/tournaments/games/${gameId}`, { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Could not load the game.");
      accept(j);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load the game.");
    }
  }, [gameId, accept]);

  // Live updates: the stream says "changed", then we fetch the new state.
  useEffect(() => {
    const first = setTimeout(() => void load(), 0);
    const es = new EventSource(`/api/tournaments/games/${gameId}/stream`);
    es.onmessage = (e) => {
      try {
        const { v } = JSON.parse(e.data) as { v: number };
        if (!viewRef.current || v > viewRef.current.version) void load();
      } catch {
        /* ignore */
      }
    };
    const poll = setInterval(() => {
      if (viewRef.current?.status === "PLAYING") void load();
    }, 8000);
    return () => {
      clearTimeout(first);
      es.close();
      clearInterval(poll);
    };
  }, [gameId, load]);

  // Redraw the clocks ten times a second while the game is on.
  useEffect(() => {
    if (view?.status !== "PLAYING") return;
    const t = setInterval(() => setClockNow(performance.now()), 100);
    return () => clearInterval(t);
  }, [view?.status]);

  // Bring the whole game (both clocks and the board) into view once it opens.
  useEffect(() => {
    if (!view || scrolled.current || !root.current) return;
    scrolled.current = true;
    root.current.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [view]);

  useEffect(() => {
    if (view?.status === "FINISHED" && !finishedOnce.current) {
      finishedOnce.current = true;
      onFinished?.();
    }
  }, [view?.status, onFinished]);

  const post = useCallback(
    async (body: Record<string, string>) => {
      let r: Response;
      try {
        r = await fetch(`/api/tournaments/games/${gameId}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
      } catch {
        // No connection (weak signal): put the board back to the real position.
        setError("Connection problem — check your internet. Your clock keeps running.");
        void load();
        return;
      }
      const j = await r.json().catch(() => ({}));
      if (j.state) accept(j.state);
      if (j.error) setError(j.error);
      else setError(null);
      if (!r.ok && !j.state) void load();
    },
    [gameId, accept, load],
  );

  // Draw the position on the board whenever the state changes.
  const chess = useMemo(() => {
    const c = new Chess();
    if (view) {
      for (const m of view.moves) {
        try {
          c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
        } catch {
          break;
        }
      }
    }
    return c;
  }, [view]);

  useEffect(() => {
    if (!view) return;
    const turn: Side = view.moves.length % 2 === 0 ? "white" : "black";
    const playing = view.status === "PLAYING" && !!view.side;
    const myTurn = playing && view.side === turn;
    const dests = new Map<Key, Key[]>();
    if (myTurn) {
      for (const m of chess.moves({ verbose: true })) {
        const list = dests.get(m.from as Key) ?? [];
        list.push(m.to as Key);
        dests.set(m.from as Key, list);
      }
    }
    const last = view.moves[view.moves.length - 1];
    applying.current = true;
    board.current?.set({
      fen: chess.fen(),
      orientation: view.side ?? "white",
      turnColor: turn,
      movableColor: myTurn ? view.side! : undefined,
      premoveColor: playing && !myTurn ? view.side! : undefined,
      dests,
      lastMove: last ? [last.slice(0, 2) as Key, last.slice(2, 4) as Key] : undefined,
      check: chess.inCheck(),
    });
    applying.current = false;
  }, [view, chess]);

  const send = useCallback(
    async (uci: string) => {
      const v = viewRef.current;
      if (!v || sending.current) return;
      sending.current = true;
      // Show the move at once; the server's answer replaces this.
      const c = new Chess();
      for (const m of v.moves) c.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] });
      try {
        c.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      } catch {
        sending.current = false;
        void load();
        return;
      }
      const elapsed = performance.now() - receivedAt.current;
      const optimistic: GameView = {
        ...v,
        moves: [...v.moves, uci],
        fen: c.fen(),
        // Freeze the clocks where they are until the server answers.
        whiteMs: v.running === "white" ? Math.max(0, v.whiteMs - elapsed) : v.whiteMs,
        blackMs: v.running === "black" ? Math.max(0, v.blackMs - elapsed) : v.blackMs,
        running: null,
        firstMoveMs: null,
      };
      viewRef.current = optimistic;
      receivedAt.current = performance.now();
      setRecvAt(receivedAt.current);
      setView(optimistic);
      try {
        await post({ action: "move", uci });
      } finally {
        sending.current = false;
      }
    },
    [post, load],
  );

  const onMove = (from: Key, to: Key, premove?: boolean) => {
    const v = viewRef.current;
    if (!v || v.status !== "PLAYING" || !v.side) return;
    const piece = chess.get(from as Square);
    const lastRank = to[1] === "8" || to[1] === "1";
    if (piece?.type === "p" && lastRank) {
      // A premove promotes to a queen, as on Lichess; otherwise ask.
      if (premove || applying.current) return void send(`${from}${to}q`);
      setPromo({ from, to });
      return;
    }
    void send(`${from}${to}`);
  };

  // Ask the server to check a clock that our countdown shows at zero.
  const elapsed = view ? Math.max(0, clockNow - recvAt) : 0;
  const wMs = view ? (view.running === "white" ? view.whiteMs - elapsed : view.whiteMs) : 0;
  const bMs = view ? (view.running === "black" ? view.blackMs - elapsed : view.blackMs) : 0;
  const firstMs = view?.firstMoveMs != null ? view.firstMoveMs - elapsed : null;
  useEffect(() => {
    if (!view || view.status !== "PLAYING") return;
    const out = (view.running && (view.running === "white" ? wMs : bMs) <= 0) || (firstMs !== null && firstMs <= 0);
    if (out && Date.now() - lastFlagCall.current > 1500) {
      lastFlagCall.current = Date.now();
      void post({ action: "flag" });
    }
  });

  if (!view) {
    return <div className="smc-card p-6 text-sm text-[#7a6e62]">{error ?? "Loading the game…"}</div>;
  }

  const bottom: Side = view.side ?? "white";
  const top = other(bottom);
  const turn: Side = view.moves.length % 2 === 0 ? "white" : "black";
  const playing = view.status === "PLAYING";
  const res = resultText(view.result, view.endReason);
  const drawFromOpponent = !!view.side && view.drawOffer === other(view.side);
  const myOffer = !!view.side && view.drawOffer === view.side;

  const playerBar = (s: Side) => {
    const p = s === "white" ? view.white : view.black;
    const ms = s === "white" ? wMs : bMs;
    const active = playing && view.running === s;
    const low = ms < 20_000;
    const waitingFirst = playing && firstMs !== null && turn === s;
    return (
      <div className="flex items-center justify-between gap-3" data-testid={`bar-${s}`}>
        <div className="flex min-w-0 items-center gap-2">
          <span className={`h-3 w-3 shrink-0 rounded-full border border-[#8a7a68] ${s === "white" ? "bg-white" : "bg-[#1a1714]"}`} />
          <span className="truncate font-semibold text-[#1a1714]">{p.name}</span>
          {p.rating > 0 && <span className="text-xs text-[#7a6e62]">{p.rating}</span>}
          {p.role === "TEACHER" && <span className="rounded-full bg-[#2a1d14] px-2 py-0.5 text-[10px] font-bold uppercase text-white">Coach</span>}
        </div>
        <div className="flex items-center gap-2">
          {waitingFirst && (
            <span className="rounded-full bg-[#fbe8c4] px-2 py-1 text-xs font-semibold text-[#7a4a12]" data-testid="first-move">
              Move in {Math.max(0, Math.ceil((firstMs ?? 0) / 1000))}s
            </span>
          )}
          <span
            data-testid={`clock-${s}`}
            className={`min-w-[92px] rounded-lg px-3 py-1.5 text-right font-mono text-2xl font-bold tabular-nums transition-colors ${
              active ? (low ? "bg-[#b3261e] text-white" : "bg-[#3a2210] text-white") : "bg-[#efe5d7] text-[#4a4038]"
            }`}
          >
            {fmtClock(ms)}
          </span>
        </div>
      </div>
    );
  };

  const pairsOfMoves: [string, string | undefined][] = [];
  for (let i = 0; i < view.san.length; i += 2) pairsOfMoves.push([view.san[i], view.san[i + 1]]);

  return (
    <div ref={root} className="grid scroll-mt-24 gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      {/* Sized so both clocks and the board fit on screen together (header ~90px, two bars ~110px). */}
      <div className="mx-auto w-full max-w-[min(760px,calc(100dvh_-_230px))] space-y-2">
        <div className="smc-card px-3 py-2">{playerBar(top)}</div>
        <div className="smc-card relative p-1.5 sm:p-2">
          <PuzzleBoard ref={board} onMove={onMove} premoves />
          {promo && (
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
                        void send(`${m.from}${m.to}${p}`);
                      }}
                      className="h-14 w-14 rounded-lg border border-[#e3d8c9] bg-white text-3xl hover:bg-[#fbe8c4]"
                      aria-label={{ q: "Queen", r: "Rook", b: "Bishop", n: "Knight" }[p]}
                    >
                      {(view.side === "white" ? { q: "♕", r: "♖", b: "♗", n: "♘" } : { q: "♛", r: "♜", b: "♝", n: "♞" })[p]}
                    </button>
                  ))}
                  <button type="button" onClick={() => { setPromo(null); void load(); }} className="h-14 w-10 rounded-lg text-[#7a6e62]" aria-label="Cancel">
                    <X className="mx-auto h-5 w-5" />
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
        <div className="smc-card px-3 py-2">{playerBar(bottom)}</div>
      </div>

      <div className="space-y-3">
        <div className="smc-card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-[#7a6e62]">
            Round {view.tournament.round} of {view.tournament.rounds} · {view.tournament.timeControl}
          </p>
          {playing ? (
            <p className="mt-1 text-sm font-semibold text-[#1a1714]" data-testid="turn">
              {view.side ? (turn === view.side ? "Your move" : "Opponent's move — you can premove") : `${turn === "white" ? "White" : "Black"} to move`}
            </p>
          ) : (
            <div className="mt-1" data-testid="result">
              <p className="smc-serif text-xl font-bold text-[#1a1714]">
                {res.title} {view.result && <span className="text-base text-[#7a6e62]">({view.result === "1/2-1/2" ? "½-½" : view.result})</span>}
              </p>
              <p className="text-sm text-[#7a6e62]">{res.why}</p>
            </div>
          )}
          {error && <p className="mt-2 text-sm text-[#b3261e]">{error}</p>}
        </div>

        {playing && view.side && (
          <div className="smc-card space-y-2 p-4">
            {drawFromOpponent && (
              <div className="rounded-lg bg-[#fbe8c4] p-3 text-sm" data-testid="draw-offer">
                <p className="font-semibold">Your opponent offers a draw.</p>
                <div className="mt-2 flex gap-2">
                  <button type="button" onClick={() => void post({ action: "draw-offer" })} className="rounded-full bg-[#3a2210] px-3 py-1.5 text-xs font-semibold text-white">
                    Accept
                  </button>
                  <button type="button" onClick={() => void post({ action: "draw-decline" })} className="smc-control rounded-full px-3 py-1.5 text-xs font-semibold">
                    Decline
                  </button>
                </div>
              </div>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                disabled={myOffer || view.moves.length < 2}
                onClick={() => void post({ action: "draw-offer" })}
                className="smc-control flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-2 text-sm font-semibold disabled:opacity-50"
              >
                <Handshake className="h-4 w-4" /> {myOffer ? "Draw offered" : "Offer draw"}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (window.confirm("Resign this game?")) void post({ action: "resign" });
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
          <div className="max-h-[260px] overflow-y-auto text-sm" data-testid="moves">
            {pairsOfMoves.length === 0 ? (
              <p className="text-[#7a6e62]">White moves first. Clocks start after both first moves.</p>
            ) : (
              <table className="w-full">
                <tbody>
                  {pairsOfMoves.map(([w, b], i) => (
                    <tr key={i} className={i % 2 ? "bg-[#f7f0e5]" : ""}>
                      <td className="w-8 px-1 text-[#7a6e62]">{i + 1}.</td>
                      <td className="px-1 font-semibold">{w}</td>
                      <td className="px-1 font-semibold">{b ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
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
}
