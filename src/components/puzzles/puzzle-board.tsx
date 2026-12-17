"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { Chessground } from "chessground";
import type { Api } from "chessground/api";
import type { Key } from "chessground/types";
import type { DrawShape } from "chessground/draw";
import "chessground/assets/chessground.base.css";
import "chessground/assets/chessground.brown.css";
import "chessground/assets/chessground.cburnett.css";
import { boardThemeClass, useBoardTheme } from "@/components/chess/board-theme";

export type BoardState = {
  fen: string;
  orientation: "white" | "black";
  turnColor: "white" | "black";
  /** Side the student may move, or undefined to lock the board */
  movableColor?: "white" | "black";
  /**
   * While it is the other side's turn: let this side queue a premove (needs
   * the `premoves` prop). It plays itself as soon as the side may move again.
   */
  premoveColor?: "white" | "black";
  dests: Map<Key, Key[]>;
  lastMove?: [Key, Key];
  check?: boolean;
  /** Arrows / circles drawn on the board (e.g. your move in red, best move in green) */
  shapes?: DrawShape[];
};

export type PuzzleBoardHandle = {
  set: (state: BoardState) => void;
  /** The underlying chessground board, for the classroom board editor. */
  api: () => Api | null;
};

/** Thin wrapper around Lichess's chessground board, painted in the chosen board colours. */
export const PuzzleBoard = forwardRef<
  PuzzleBoardHandle,
  {
    /** `premove` is true when a queued premove just played itself. */
    onMove?: (from: Key, to: Key, premove?: boolean) => void;
    /** Called when a square is clicked (used by the board editor). */
    onSelect?: (key: Key) => void;
    /** A picture of the position only: no moves, no coordinates. */
    viewOnly?: boolean;
    /** Allow premoves (queued while the opponent is to move), like Lichess. */
    premoves?: boolean;
    className?: string;
  }
>(function PuzzleBoard({ onMove, onSelect, viewOnly = false, premoves = false, className }, ref) {
  const [theme] = useBoardTheme();
  const el = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const viewOnlyRef = useRef(viewOnly);
  const premovesRef = useRef(premoves);
  const lastState = useRef<BoardState | null>(null);

  const apply = (s: BoardState) => {
    const a = api.current;
    if (!a) return;
    const premoveSide = premovesRef.current && !s.movableColor ? s.premoveColor : undefined;
    // Nothing may move (puzzle over, review): forget any queued premove.
    if (!s.movableColor && !premoveSide) a.cancelPremove();
    a.set({
      fen: s.fen,
      orientation: s.orientation,
      turnColor: s.turnColor,
      lastMove: s.lastMove,
      check: s.check ? s.turnColor : false,
      movable: { color: s.movableColor ?? premoveSide, dests: s.movableColor ? s.dests : new Map() },
      // Keep a piece the player picked up while waiting (it becomes a premove/move).
      ...(premoveSide ? {} : { selected: undefined }),
    });
    a.setAutoShapes(s.shapes ?? []);
    // Our turn again: play the queued premove, if it is legal now.
    if (s.movableColor && premovesRef.current) a.playPremove();
  };

  useEffect(() => {
    if (!el.current) return;
    api.current = Chessground(el.current, {
      fen: "8/8/8/8/8/8/8/8",
      coordinates: !viewOnlyRef.current,
      viewOnly: viewOnlyRef.current,
      animation: { enabled: true, duration: 200 },
      highlight: { lastMove: true, check: true },
      premovable: { enabled: premovesRef.current, showDests: true, castle: true },
      draggable: { showGhost: true },
      // Phones: dragging a piece must not scroll the page (keeps the board steady).
      blockTouchScroll: !viewOnlyRef.current,
      drawable: { enabled: false, visible: true },
      events: { select: (key) => onSelectRef.current?.(key) },
      movable: { free: false, showDests: true, events: { after: (from, to, meta) => onMoveRef.current?.(from, to, !!meta?.premove) } },
    });
    // If the board is rebuilt (e.g. remounted), show the last position again.
    if (lastState.current) apply(lastState.current);
    // Chessground remembers where the board is on screen. If the layout
    // shifts (phone address bar, fonts loading, rotating the phone), a tap
    // could land on the neighbouring square — so re-measure on every resize.
    const ro = new ResizeObserver(() => api.current?.redrawAll());
    ro.observe(el.current);
    const onScroll = () => api.current?.state.dom.bounds.clear();
    window.addEventListener("scroll", onScroll, { passive: true, capture: true });
    return () => {
      ro.disconnect();
      window.removeEventListener("scroll", onScroll, { capture: true });
      api.current?.destroy();
    };
  }, []);

  useImperativeHandle(ref, () => ({
    set: (s) => {
      lastState.current = s;
      apply(s);
    },
    api: () => api.current,
  }));

  return (
    <div
      className={`smc-puzzle-board aspect-square w-full touch-none select-none overflow-hidden rounded-xl ${boardThemeClass(theme)} ${
        className ?? "shadow-[0_10px_30px_-12px_rgba(60,35,15,0.45)]"
      }`}
    >
      <div ref={el} className="h-full w-full" />
    </div>
  );
});
