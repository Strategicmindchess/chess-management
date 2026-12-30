"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Eye, X } from "lucide-react";
import { MiniBoard } from "@/components/chess/pieces";
import { fmtClock, resultText } from "@/components/tournaments/tournament-game";
import { resultCell, type GameItem } from "@/components/tournaments/live-games";
import type { GameView } from "@/lib/tournaments/service";

/**
 * A small board that pops up when a result (1, 0, ½ or the star of a game in
 * play) beside a player's name is clicked. A game in play keeps moving.
 */
export function GamePeek({ g, onOpen, onClose }: { g: GameItem; onOpen: (gameId: string) => void; onClose: () => void }) {
  const [view, setView] = useState<GameView | null>(null);
  const [error, setError] = useState(false);
  const closeButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const r = await fetch(`/api/tournaments/games/${g.id}`, { cache: "no-store" });
        if (!r.ok) throw new Error();
        const j = (await r.json()) as GameView;
        if (!alive) return;
        setView(j);
        setError(false);
        if (j.status !== "PLAYING") return;
      } catch {
        if (alive) setError(true);
      }
      if (alive) timer = setTimeout(() => void load(), 2000);
    };
    void load();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [g.id]);

  useEffect(() => {
    closeButton.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const live = view ? view.status === "PLAYING" : g.status === "PLAYING";
  const bar = (side: "white" | "black") => (
    <div className="flex items-center justify-between gap-2 py-1.5 text-sm">
      <span className="flex min-w-0 items-center gap-1.5 font-semibold">
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full border border-[#8a7a68] ${side === "white" ? "bg-white" : "bg-[#1a1714]"}`} />
        <span className="truncate">{side === "white" ? g.white : g.black}</span>
        <span className="shrink-0 text-xs font-normal text-[#9a8f84]">{side === "white" ? g.whiteRating : g.blackRating}</span>
      </span>
      {view && <span className="shrink-0 font-mono text-xs font-bold text-[#7a6e62]">{fmtClock(side === "white" ? view.whiteMs : view.blackMs, false)}</span>}
    </div>
  );
  const last = view?.moves[view.moves.length - 1];
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label={`${g.white} against ${g.black}`} data-testid="game-peek">
      <div className="w-full max-w-[320px] rounded-2xl bg-[#fffdf9] p-3 text-[#1a1714] shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-bold uppercase tracking-wide text-[#7a6e62]">
            Round {g.round} · {live ? <span className="text-[#b3261e]">live</span> : <span className="text-[#1a1714]">{resultCell(view?.result ?? g.result)}</span>}
          </p>
          <button ref={closeButton} type="button" onClick={onClose} className="smc-control rounded-full p-1.5" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>
        {bar("black")}
        {view ? <MiniBoard fen={view.fen} last={last?.slice(0, 4)} /> : <div className="flex aspect-square w-full items-center justify-center rounded-md bg-[#f3ece2] text-sm text-[#7a6e62]">{error ? "Could not load the game" : "Loading…"}</div>}
        {bar("white")}
        {!live && <p className="pb-1 text-center text-xs text-[#7a6e62]">{resultText(view?.result ?? g.result, view?.endReason ?? g.endReason).why}</p>}
        <button type="button" onClick={() => onOpen(g.id)} className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-full bg-[#3a2210] px-4 py-2 text-sm font-semibold text-white hover:bg-[#5a3a24]">
          <Eye className="h-4 w-4" /> {live ? "Watch this game" : "Open this game"}
        </button>
      </div>
    </div>,
    document.body,
  );
}
