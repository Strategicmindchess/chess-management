"use client";

import { memo, useEffect, useRef, useState } from "react";
import { ChevronDown, Eye, Radio } from "lucide-react";
import { MiniBoard } from "@/components/chess/pieces";
import { fmtClock, RatingChange, resultText } from "@/components/tournaments/tournament-game";
import type { LiveBoards, TournamentView } from "@/lib/tournaments/service";

export type GameItem = TournamentView["games"][number];
type Result = "1-0" | "0-1" | "1/2-1/2";
type Board = LiveBoards["boards"][number];

const START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR";
const FIRST_SHOWN = 6;

export const resultCell = (r: string | null) => (r === "1/2-1/2" ? "½-½" : r === "bye" ? "bye" : r === "half" ? "½ bye" : (r ?? "…"));

/** The admin's (or class coach's) way to set or correct a result. */
function SetResult({ g, onSet }: { g: GameItem; onSet: (gameId: string, r: Result) => void }) {
  return (
    <select
      aria-label="Set result"
      value=""
      onChange={(e) => {
        const v = e.target.value as Result;
        if (v && window.confirm(`Set ${g.white} v ${g.black} to ${v}?`)) onSet(g.id, v);
      }}
      className="smc-control h-7 shrink-0 rounded px-1 text-xs"
    >
      <option value="">Set</option>
      <option value="1-0">1-0</option>
      <option value="0-1">0-1</option>
      <option value="1/2-1/2">½-½</option>
    </select>
  );
}

const MiniClock = memo(function MiniClock({ ms, at, running }: { ms: number; at: number; running: boolean }) {
  const [now, setNow] = useState(at);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(performance.now()), 1000);
    return () => clearInterval(t);
  }, [running, at]);
  const left = running ? ms - Math.max(0, now - at) : ms;
  return <span className={`shrink-0 rounded px-1 font-mono text-[11px] font-bold tabular-nums ${running ? (left < 20_000 ? "bg-[#b3261e] text-white" : "bg-[#3a2210] text-white") : "text-[#7a6e62]"}`}>{fmtClock(left, false)}</span>;
});

const LiveCard = memo(function LiveCard({
  g,
  b,
  at,
  onWatch,
  onPlayer,
}: {
  g: GameItem;
  b: Board | undefined;
  at: number;
  onWatch: (gameId: string) => void;
  onPlayer: (playerId: string) => void;
}) {
  const bar = (side: "white" | "black") => (
    <div className="flex items-center justify-between gap-1 px-0.5 py-1 text-[12px] leading-none">
      <button
        type="button"
        onClick={() => onPlayer(side === "white" ? g.whiteId : g.blackId!)}
        className="flex min-w-0 items-center gap-1 font-semibold text-[#1a1714] underline-offset-2 hover:underline"
      >
        <span className={`h-2 w-2 shrink-0 rounded-full border border-[#8a7a68] ${side === "white" ? "bg-white" : "bg-[#1a1714]"}`} />
        <span className="truncate py-px">{side === "white" ? g.white : g.black}</span>
        <span className="hidden shrink-0 text-[10px] font-normal text-[#9a8f84] @min-[185px]:inline">{side === "white" ? g.whiteRating : g.blackRating}</span>
      </button>
      {b && <MiniClock ms={side === "white" ? b.whiteMs : b.blackMs} at={at} running={b.running === side} />}
    </div>
  );
  return (
    <li className="@container min-w-0 rounded-xl border border-[#efe5d7] bg-white p-1.5" data-testid="live-game">
      {bar("black")}
      <button type="button" onClick={() => onWatch(g.id)} className="block w-full" aria-label={`Watch ${g.white} against ${g.black}`} title="Watch this game">
        <MiniBoard fen={b?.fen ?? START} last={b?.last} />
      </button>
      {bar("white")}
    </li>
  );
});

/**
 * The games being played right now, as small boards with the players' names
 * and clocks. The boards are only asked for while this part of the page is on
 * screen, so it costs a player nothing during their own game.
 */
export function LivePairings({
  tournamentId,
  games,
  manage,
  onWatch,
  onPlayer,
  onSetResult,
}: {
  tournamentId: string;
  /** Games being played (best boards first). */
  games: GameItem[];
  manage: boolean;
  onWatch: (gameId: string) => void;
  onPlayer: (playerId: string) => void;
  onSetResult: (gameId: string, r: Result) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  const [all, setAll] = useState(false);
  const [data, setData] = useState<{ at: number; boards: Map<string, Board> }>({ at: 0, boards: new Map() });
  const any = games.length > 0;

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver((e) => setSeen(e.some((x) => x.isIntersecting)), { rootMargin: "100px" });
    io.observe(el);
    return () => io.disconnect();
  }, [any]);

  useEffect(() => {
    if (!seen || !any) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const next = async () => {
      if (document.visibilityState === "visible") {
        try {
          const r = await fetch(`/api/tournaments/${tournamentId}/boards`, { cache: "no-store" });
          const j = (await r.json()) as LiveBoards;
          if (alive && r.ok)
            setData((old) => ({
              at: performance.now(),
              // Boards nobody moved on keep their object, so only changed ones are drawn again.
              boards: new Map(j.boards.map((b) => { const o = old.boards.get(b.id); return [b.id, o && !b.running && o.fen === b.fen && !o.running ? o : b]; })),
            }));
        } catch {
          /* offline: keep what we have */
        }
      }
      if (alive) timer = setTimeout(() => void next(), 1800);
    };
    void next();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [seen, any, tournamentId]);

  if (!any) return null;
  const shown = all ? games : games.slice(0, FIRST_SHOWN);
  return (
    <div ref={root} className="smc-card p-3 sm:p-5" data-testid="live-pairings">
      <h2 className="smc-serif mb-3 flex items-center gap-2 px-1 text-xl font-bold">
        <Radio className="h-5 w-5 text-[#b3261e]" /> Live games
        <span className="rounded-full bg-[#b3261e] px-2 py-0.5 text-[11px] font-bold text-white">{games.length}</span>
      </h2>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(min(150px,46%),1fr))] gap-2 sm:gap-3">
        {shown.map((g) => (
          <LiveCard key={g.id} g={g} b={data.boards.get(g.id)} at={data.at} onWatch={onWatch} onPlayer={onPlayer} />
        ))}
      </ul>
      {games.length > FIRST_SHOWN && (
        <button type="button" onClick={() => setAll(!all)} className="smc-control mx-auto mt-3 flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold" data-testid="all-live">
          {all ? "Show fewer" : `Show all ${games.length} live games`} <ChevronDown className={`h-4 w-4 ${all ? "rotate-180" : ""}`} />
        </button>
      )}
      {manage && (
        <details className="mt-3 rounded-lg border border-[#efe5d7] px-3 py-2 text-sm">
          <summary className="cursor-pointer text-xs font-semibold text-[#7a6e62]">Set the result of a live game</summary>
          <ul className="mt-2 space-y-1.5">
            {games.map((g) => (
              <li key={g.id} className="flex items-center gap-2">
                <span className="w-5 text-xs text-[#7a6e62]">{g.board}</span>
                <span className="min-w-0 flex-1 truncate">
                  {g.white} <span className="text-[#9a8f84]">v</span> {g.black}
                </span>
                <SetResult g={g} onSet={onSetResult} />
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

/** One finished game (or bye) in a list; a click opens it on the board. */
export function GameRow({
  g,
  onOpen,
  onPlayer,
  manage = false,
  onSetResult,
}: {
  g: GameItem;
  onOpen: (gameId: string) => void;
  onPlayer?: (playerId: string) => void;
  manage?: boolean;
  onSetResult?: (gameId: string, r: Result) => void;
}) {
  const name = (id: string, n: string) =>
    onPlayer ? (
      <button type="button" onClick={() => onPlayer(id)} className="font-semibold underline-offset-2 hover:underline">
        {n}
      </button>
    ) : (
      <span className="font-semibold">{n}</span>
    );
  if (!g.black)
    return (
      <div className="flex items-center gap-2 text-[#7a6e62]">
        <span className="w-5 text-xs">–</span>
        <span className="flex-1 text-[#1a1714]">{name(g.whiteId, g.white)}</span>
        <span className="text-xs font-bold">{g.result === "half" ? "½ (late join)" : "bye (1)"}</span>
      </div>
    );
  return (
    <div className="flex items-center gap-2">
      <span className="w-5 text-xs text-[#7a6e62]">{g.board}</span>
      <span className="min-w-0 flex-1 truncate">
        {name(g.whiteId, g.white)} <span className="text-[#9a8f84]">v</span> {name(g.blackId!, g.black)}
      </span>
      <span className="shrink-0 font-mono text-xs font-bold" title={g.endReason ? resultText(g.result, g.endReason).why : ""}>
        {g.status === "PLAYING" ? <span className="text-[#b3261e]">live</span> : resultCell(g.result)}
      </span>
      <button type="button" onClick={() => onOpen(g.id)} className="shrink-0 text-[#7a6e62] hover:text-[#1a1714]" aria-label="Open the game" title="Open the game">
        <Eye className="h-4 w-4" />
      </button>
      {manage && onSetResult && <SetResult g={g} onSet={onSetResult} />}
    </div>
  );
}

/** Finished games, tucked away: opened with a click, one round at a time. */
export function CompletedGames({
  games,
  currentRound,
  manage,
  onOpen,
  onPlayer,
  onSetResult,
}: {
  games: GameItem[];
  currentRound: number;
  manage: boolean;
  onOpen: (gameId: string) => void;
  onPlayer: (playerId: string) => void;
  onSetResult: (gameId: string, r: Result) => void;
}) {
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);
  const done = games.filter((g) => g.status !== "PLAYING");
  const real = done.filter((g) => g.black).length;
  if (!done.length) return null;
  const round = picked ?? Math.max(...done.map((g) => g.round), 1);
  const list = done.filter((g) => g.round === round).sort((a, b) => a.board - b.board);
  return (
    <div className="smc-card p-4 sm:p-5" data-testid="completed">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex w-full items-center justify-between gap-2 text-left" data-testid="completed-toggle">
        <span className="smc-serif text-xl font-bold text-[#1a1714]">
          Completed games <span className="align-middle text-sm font-semibold text-[#7a6e62]">({real})</span>
        </span>
        <ChevronDown className={`h-5 w-5 shrink-0 text-[#7a6e62] transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="mt-3">
          <div className="mb-3 flex flex-wrap gap-1.5">
            {Array.from({ length: currentRound }, (_, i) => i + 1).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setPicked(r)}
                className={`rounded-full px-3 py-1 text-xs font-semibold ${r === round ? "bg-[#3a2210] text-white" : "smc-control"}`}
              >
                Round {r}
              </button>
            ))}
          </div>
          {list.length === 0 ? (
            <p className="text-sm text-[#7a6e62]">No finished games in this round yet.</p>
          ) : (
            <ul className="space-y-1.5" data-testid="completed-list">
              {list.map((g) => (
                <li key={g.id} className="rounded-lg border border-[#efe5d7] px-3 py-2 text-sm">
                  <GameRow g={g} onOpen={onOpen} onPlayer={onPlayer} manage={manage} onSetResult={onSetResult} />
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

export { RatingChange };
