"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { Chessground } from "chessground";
import type { Api } from "chessground/api";
import type { Key } from "chessground/types";
import type { DrawShape } from "chessground/draw";
import "chessground/assets/chessground.base.css";
import "chessground/assets/chessground.brown.css";
import "chessground/assets/chessground.cburnett.css";

export type BoardState = {
  fen: string;
  orientation: "white" | "black";
  turnColor: "white" | "black";
  /** Side the student may move, or undefined to lock the board */
  movableColor?: "white" | "black";
  dests: Map<Key, Key[]>;
  lastMove?: [Key, Key];
  check?: boolean;
  /** Arrows / circles drawn on the board (e.g. your move in red, best move in green) */
  shapes?: DrawShape[];
};

export type PuzzleBoardHandle = {
  set: (state: BoardState) => void;
};

/** Thin wrapper around Lichess's chessground board. */
export const PuzzleBoard = forwardRef<PuzzleBoardHandle, { onMove: (from: Key, to: Key) => void }>(function PuzzleBoard(
  { onMove },
  ref,
) {
  const el = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;

  useEffect(() => {
    if (!el.current) return;
    api.current = Chessground(el.current, {
      fen: "8/8/8/8/8/8/8/8",
      coordinates: true,
      animation: { enabled: true, duration: 200 },
      highlight: { lastMove: true, check: true },
      premovable: { enabled: false },
      draggable: { showGhost: true },
      drawable: { enabled: false, visible: true },
      movable: { free: false, showDests: true, events: { after: (from, to) => onMoveRef.current(from, to) } },
    });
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
      api.current?.set({
        fen: s.fen,
        orientation: s.orientation,
        turnColor: s.turnColor,
        lastMove: s.lastMove,
        check: s.check ? s.turnColor : false,
        movable: { color: s.movableColor, dests: s.movableColor ? s.dests : new Map() },
        selected: undefined,
      });
      api.current?.setAutoShapes(s.shapes ?? []);
    },
  }));

  return (
    <div className="smc-puzzle-board aspect-square w-full touch-none select-none overflow-hidden rounded-xl shadow-[0_10px_30px_-12px_rgba(60,35,15,0.45)]">
      <div ref={el} className="h-full w-full" />
    </div>
  );
});
