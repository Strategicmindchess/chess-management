"use client";

import { memo, useMemo } from "react";
import "chessground/assets/chessground.base.css";
import "chessground/assets/chessground.brown.css";
import "chessground/assets/chessground.cburnett.css";
import { boardThemeClass, useBoardTheme } from "@/components/chess/board-theme";

const ROLE: Record<string, string> = { p: "pawn", n: "knight", b: "bishop", r: "rook", q: "queen", k: "king" };
const FILES = "abcdefgh";

// The markup is built only from the fixed names above, never from text people type.
const pieceTag = (letter: string, style = "") => `<piece class="${letter === letter.toLowerCase() ? "black" : "white"} ${ROLE[letter.toLowerCase()]}"${style ? ` style="${style}"` : ""}></piece>`;

function boardHtml(fen: string, last: string) {
  let html = "";
  for (const key of [last.slice(0, 2), last.slice(2, 4)]) {
    const f = FILES.indexOf(key[0] ?? "x");
    const r = Number(key[1]);
    if (f >= 0 && r >= 1 && r <= 8) html += `<square class="last-move" style="left:${f * 12.5}%;top:${(8 - r) * 12.5}%"></square>`;
  }
  fen.split(" ")[0].split("/").forEach((row, r) => {
    let f = 0;
    for (const ch of row) {
      if (/[1-8]/.test(ch)) f += Number(ch);
      else if (ROLE[ch.toLowerCase()]) html += pieceTag(ch, `left:${f++ * 12.5}%;top:${r * 12.5}%`);
    }
  });
  return `<cg-container><cg-board>${html}</cg-board></cg-container>`;
}

/** A small picture of a position (for lists of games): light enough to show dozens at once. */
export const MiniBoard = memo(function MiniBoard({ fen, last = "", className = "" }: { fen: string; last?: string; className?: string }) {
  const [theme] = useBoardTheme();
  const html = useMemo(() => boardHtml(fen, last), [fen, last]);
  return (
    <div className={`smc-mini-board aspect-square w-full overflow-hidden rounded-md ${boardThemeClass(theme)} ${className}`}>
      <div className="cg-wrap h-full w-full" dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
});

// ─── Captured pieces and the material advantage ──────────────────────────────

const START = { p: 8, n: 2, b: 2, r: 2, q: 1 } as const;
const VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9 } as const;
type Kind = keyof typeof START;
const KINDS: Kind[] = ["p", "n", "b", "r", "q"];

export type Material = {
  /** What this side has taken, e.g. { p: 2, n: 1 }. */
  taken: Record<Kind, number>;
  /** Points ahead (0 when level or behind). */
  ahead: number;
};

/** What each side has captured and who is ahead, worked out from the position. */
export function material(fen: string): { white: Material; black: Material } {
  const count = { w: { p: 0, n: 0, b: 0, r: 0, q: 0 }, b: { p: 0, n: 0, b: 0, r: 0, q: 0 } };
  for (const ch of fen.split(" ")[0]) {
    const k = ch.toLowerCase() as Kind;
    if (k in START) count[ch === k ? "b" : "w"][k]++;
  }
  const lost = (c: Record<Kind, number>): Record<Kind, number> => {
    // Extra queens, knights… were pawns once: those pawns were promoted, not captured.
    const promoted = KINDS.reduce((s, k) => s + (k === "p" ? 0 : Math.max(0, c[k] - START[k])), 0);
    return {
      p: Math.max(0, START.p - c.p - promoted),
      n: Math.max(0, START.n - c.n),
      b: Math.max(0, START.b - c.b),
      r: Math.max(0, START.r - c.r),
      q: Math.max(0, START.q - c.q),
    };
  };
  const points = (c: Record<Kind, number>) => KINDS.reduce((s, k) => s + c[k] * VALUE[k], 0);
  const diff = points(count.w) - points(count.b);
  return {
    white: { taken: lost(count.b), ahead: Math.max(0, diff) },
    black: { taken: lost(count.w), ahead: Math.max(0, -diff) },
  };
}

/** The pieces `side` has captured, with +N when that side is ahead (as on chess.com). */
export const CapturedPieces = memo(function CapturedPieces({ side, fen }: { side: "white" | "black"; fen: string }) {
  const m = useMemo(() => material(fen)[side], [fen, side]);
  const html = KINDS.filter((k) => m.taken[k] > 0)
    .map((k) => `<span>${pieceTag(side === "white" ? k : k.toUpperCase()).repeat(m.taken[k])}</span>`)
    .join("");
  return (
    <span className="flex h-[18px] items-center gap-1.5" data-testid={`captured-${side}`} data-ahead={m.ahead}>
      {html && <span className="cg-wrap smc-captured" aria-hidden dangerouslySetInnerHTML={{ __html: html }} />}
      {m.ahead > 0 && <span className="text-[13px] font-bold leading-none text-[#4a4038]">+{m.ahead}</span>}
    </span>
  );
});
