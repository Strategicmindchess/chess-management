"use client";

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { Ban, Eye, X } from "lucide-react";
import { RatingChange, resultText } from "@/components/tournaments/tournament-game";
import type { TournamentView } from "@/lib/tournaments/service";

const scoreText = (n: number) => (Number.isInteger(n) ? String(n) : `${Math.floor(n) || ""}½`);

/**
 * One player's games in the tournament, opened by clicking their name
 * anywhere on the page. Each game opens on the board. Admins can ban or
 * disqualify the player from here.
 */
export function PlayerGames({
  playerId,
  view,
  manage,
  isAdmin,
  pending,
  onOpen,
  onClose,
  onDisqualify,
  onRemove,
  onBan,
}: {
  playerId: string;
  view: TournamentView;
  manage: boolean;
  isAdmin: boolean;
  pending: boolean;
  onOpen: (gameId: string) => void;
  onClose: () => void;
  onDisqualify: (playerId: string, disqualified: boolean) => void;
  /** Given to coaches: takes a student out of this tournament. */
  onRemove?: (playerId: string) => void;
  onBan: (playerId: string) => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const p = view.standings.find((s) => s.id === playerId);
  const games = view.games.filter((g) => g.whiteId === playerId || g.blackId === playerId).sort((a, b) => a.round - b.round);
  const name = p?.name ?? "Removed player";

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/45 p-0 sm:items-center sm:p-4" onClick={onClose} role="dialog" aria-modal="true" aria-label={`${name}'s games`} data-testid="player-games">
      <div className="max-h-[88dvh] w-full max-w-lg overflow-y-auto overscroll-contain rounded-t-2xl bg-[#fffdf9] p-4 text-[#1a1714] shadow-2xl sm:rounded-2xl sm:p-5" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="smc-serif truncate text-2xl font-bold">{name}</p>
            {p && (
              <p className="text-sm text-[#7a6e62]">
                {view.tournament.kind === "BLITZ" ? "Blitz" : "Rapid"} rating <b className="text-[#1a1714]">{p.rating}</b> <RatingChange diff={p.ratingDiff} />
                {p.rank > 0 && ` · #${p.rank}`} · {scoreText(p.score)} {p.score === 1 ? "point" : "points"}
                {p.performance !== null && ` · performance ${p.performance}`}
              </p>
            )}
            {p?.banned && <p className="mt-1 text-xs font-bold uppercase text-[#b3261e]">Banned from SMC tournaments</p>}
          </div>
          <button type="button" onClick={onClose} className="smc-control shrink-0 rounded-full p-2" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>

        {games.length === 0 ? (
          <p className="mt-4 text-sm text-[#7a6e62]">No games in this tournament yet.</p>
        ) : (
          <ul className="mt-4 space-y-1.5">
            {games.map((g) => {
              const white = g.whiteId === playerId;
              if (!g.black)
                return (
                  <li key={g.id} className="flex items-center gap-3 rounded-xl border border-[#efe5d7] px-3 py-2.5 text-sm text-[#7a6e62]">
                    <span className="w-8 text-xs font-bold">R{g.round}</span>
                    <span className="flex-1">{g.result === "half" ? "Joined during this round" : "Bye — no opponent this round"}</span>
                    <b>{g.result === "half" ? "½" : "1"}</b>
                  </li>
                );
              const live = g.status === "PLAYING";
              const won = g.result === "1/2-1/2" ? null : (g.result === "1-0") === white;
              const diff = white ? g.whiteDiff : g.blackDiff;
              return (
                <li key={g.id}>
                  <button
                    type="button"
                    onClick={() => onOpen(g.id)}
                    className="flex w-full items-center gap-3 rounded-xl border border-[#efe5d7] bg-white px-3 py-2.5 text-left text-sm hover:border-[#e0a43a] hover:bg-[#fff8ea]"
                    data-testid="player-game"
                  >
                    <span className="w-8 text-xs font-bold text-[#7a6e62]">R{g.round}</span>
                    <span className={`h-3 w-3 shrink-0 rounded-full border border-[#8a7a68] ${white ? "bg-white" : "bg-[#1a1714]"}`} title={white ? "White" : "Black"} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">
                        v {white ? g.black : g.white} <span className="text-xs font-normal text-[#9a8f84]">{white ? g.blackRating : g.whiteRating}</span>
                      </span>
                      <span className="block text-xs text-[#7a6e62]">{live ? "Being played now" : resultText(g.result, g.endReason).why}</span>
                    </span>
                    <RatingChange diff={diff} className="text-xs" />
                    <span className={`w-10 text-right font-bold ${live ? "text-[#b3261e]" : won === null ? "text-[#b07a1a]" : won ? "text-[#3d7a1e]" : "text-[#b3261e]"}`}>
                      {live ? "LIVE" : g.result ? (won === null ? "½" : won ? "Won" : "Lost") : "–"}
                    </span>
                    <Eye className="h-4 w-4 shrink-0 text-[#7a6e62]" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {onRemove && p && p.role === "STUDENT" && !p.disqualified && (
          <div className="mt-4 border-t border-[#efe5d7] pt-4">
            <button type="button" disabled={pending} onClick={() => onRemove(p.id)} className="smc-control rounded-full px-4 py-2 text-sm font-semibold text-[#b3261e]">
              Remove from this tournament
            </button>
          </div>
        )}
        {manage && p && (
          <div className="mt-4 flex flex-wrap gap-2 border-t border-[#efe5d7] pt-4">
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                if (window.confirm(p.disqualified ? `Allow ${p.name} back in this tournament?` : `Disqualify ${p.name} from this tournament? They get no points here.`)) onDisqualify(p.id, !p.disqualified);
              }}
              className="smc-control rounded-full px-4 py-2 text-sm font-semibold text-[#b3261e]"
            >
              {p.disqualified ? "Undo disqualification" : "Disqualify (this tournament)"}
            </button>
            {isAdmin && !p.banned && p.role !== "ADMIN" && (
              <button
                type="button"
                disabled={pending}
                onClick={() => onBan(p.id)}
                className="flex items-center gap-1.5 rounded-full bg-[#b3261e] px-4 py-2 text-sm font-semibold text-white hover:bg-[#8f1d17]"
                data-testid="ban"
              >
                <Ban className="h-4 w-4" /> Ban for cheating
              </button>
            )}
            {isAdmin && p.banned && <p className="self-center text-xs text-[#7a6e62]">To unban: Tournaments page → Banned players.</p>}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
