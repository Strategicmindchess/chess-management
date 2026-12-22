"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { Chessground } from "chessground";
import type { Api } from "chessground/api";
import type { Config } from "chessground/config";
import type { Key } from "chessground/types";
import { read as readFen } from "chessground/fen";
import type { DrawShape } from "chessground/draw";
import "chessground/assets/chessground.base.css";
import "chessground/assets/chessground.brown.css";
import "chessground/assets/chessground.cburnett.css";
import { BOARD_FLIP_EVENT, boardThemeClass, useBoardTheme } from "@/components/chess/board-theme";
import { pieceCount, playMoveSound } from "@/lib/chess-sound";

/** The starting position: shown whenever a board has nothing else to show. */
export const START_BOARD_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR";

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

const opposite = (c: "white" | "black") => (c === "white" ? "black" : "white");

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
    /** The player turned the board round (true) or back (false), e.g. to swap the names beside it. */
    onFlipped?: (flipped: boolean) => void;
    className?: string;
  }
>(function PuzzleBoard({ onMove, onSelect, viewOnly = false, premoves = false, onFlipped, className }, ref) {
  const [theme] = useBoardTheme();
  const box = useRef<HTMLDivElement>(null);
  const el = useRef<HTMLDivElement>(null);
  const api = useRef<Api | null>(null);
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onFlippedRef = useRef(onFlipped);
  onFlippedRef.current = onFlipped;
  const viewOnlyRef = useRef(viewOnly);
  const premovesRef = useRef(premoves);
  const lastState = useRef<BoardState | null>(null);
  // Flip: the player turned the board round. Undone when the side the board
  // should face changes (a new puzzle for the other colour, a new game).
  const flipped = useRef(false);
  const base = useRef<"white" | "black">("white");

  const facing = (o: "white" | "black") => {
    if (o !== base.current) {
      base.current = o;
      if (flipped.current) onFlippedRef.current?.(false);
      flipped.current = false;
    }
    return flipped.current ? opposite(o) : o;
  };

  // The position shown last, to play a move sound when a new move arrives.
  const shown = useRef<{ fen: string; last: string } | null>(null);

  const apply = (s: BoardState) => {
    const a = api.current;
    if (!a) return;
    const last = s.lastMove ? s.lastMove.join("") : "";
    const prev = shown.current;
    if (!viewOnlyRef.current && prev && last && last !== prev.last && s.fen.split(" ")[0] !== prev.fen.split(" ")[0]) {
      playMoveSound(pieceCount(s.fen) < pieceCount(prev.fen));
    }
    // Arrows and circles the player drew stay until the position changes
    // (chessground would otherwise wipe them on every refresh).
    const samePosition = !!prev && s.fen.split(" ")[0] === prev.fen.split(" ")[0];
    const drawn = samePosition ? a.state.drawable.shapes : [];
    shown.current = { fen: s.fen, last };
    const premoveSide = premovesRef.current && !s.movableColor ? s.premoveColor : undefined;
    // Nothing may move (puzzle over, review): forget any queued premove.
    if (!s.movableColor && !premoveSide) a.cancelPremove();
    // A piece picked up while the opponent was thinking stays picked up when
    // their move arrives (unless it was captured), so no click is lost.
    const picked = premovesRef.current && s.movableColor ? a.state.selected : undefined;
    const keepPicked = !!picked && readFen(s.fen).get(picked)?.color === s.movableColor;
    a.set({
      fen: s.fen,
      orientation: facing(s.orientation),
      turnColor: s.turnColor,
      lastMove: s.lastMove,
      check: s.check ? s.turnColor : false,
      movable: { color: s.movableColor ?? premoveSide, dests: s.movableColor ? s.dests : new Map() },
      // Keep a piece the player picked up while waiting (it becomes a premove/move).
      ...(premoveSide || keepPicked ? {} : { selected: undefined }),
    });
    if (drawn.length) a.setShapes(drawn);
    a.setAutoShapes(s.shapes ?? []);
    // Our turn again: play the queued premove, if it is legal now.
    if (s.movableColor && premovesRef.current) a.playPremove();
  };

  useEffect(() => {
    if (!el.current) return;
    api.current = Chessground(el.current, {
      // Never a blank board: the starting position until there is something to show.
      fen: START_BOARD_FEN,
      coordinates: !viewOnlyRef.current,
      // Numbers on the left, letters at the bottom (see .smc-puzzle-board coords in globals.css).
      ...({ ranksPosition: "left" } as Config),
      viewOnly: viewOnlyRef.current,
      animation: { enabled: true, duration: 200 },
      highlight: { lastMove: true, check: true },
      premovable: { enabled: premovesRef.current, showDests: true, castle: true },
      draggable: { showGhost: true },
      // Phones: dragging a piece must not scroll the page (keeps the board steady).
      blockTouchScroll: !viewOnlyRef.current,
      // Right-click and drag to draw arrows, right-click a square for a circle
      // (Shift/Ctrl/Alt change the colour); a normal click clears them.
      drawable: { enabled: !viewOnlyRef.current, visible: true, eraseOnClick: true },
      events: { select: (key) => onSelectRef.current?.(key) },
      movable: { free: false, showDests: true, color: undefined, events: { after: (from, to, meta) => onMoveRef.current?.(from, to, !!meta?.premove) } },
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
    // The board is locked in place: the mouse wheel over it doesn't move the page.
    const node = box.current;
    const onWheel = (e: WheelEvent) => e.preventDefault();
    if (!viewOnlyRef.current) node?.addEventListener("wheel", onWheel, { passive: false });
    // "Flip board" (next to the board colours): turns every board on screen.
    const onFlip = () => {
      const a = api.current;
      if (!a || viewOnlyRef.current || !node || node.getClientRects().length === 0) return; // hidden tab
      flipped.current = !flipped.current;
      a.toggleOrientation();
      onFlippedRef.current?.(flipped.current);
    };
    window.addEventListener(BOARD_FLIP_EVENT, onFlip);
    return () => {
      ro.disconnect();
      window.removeEventListener("scroll", onScroll, { capture: true });
      node?.removeEventListener("wheel", onWheel);
      window.removeEventListener(BOARD_FLIP_EVENT, onFlip);
      api.current?.destroy();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- the board is built once; apply() only reads refs

  useImperativeHandle(ref, () => ({
    set: (s) => {
      lastState.current = s;
      apply(s);
    },
    // Callers that drive chessground directly still respect the player's flip.
    api: () => {
      const a = api.current;
      if (!a) return null;
      return {
        ...a,
        set: (c: Config) => a.set(c.orientation ? { ...c, orientation: facing(c.orientation) } : c),
      } as Api;
    },
  }));

  return (
    <div
      ref={box}
      className={`smc-puzzle-board aspect-square w-full touch-none select-none overflow-hidden overscroll-contain rounded-xl ${boardThemeClass(theme)} ${
        className ?? "shadow-[0_10px_30px_-12px_rgba(60,35,15,0.45)]"
      }`}
    >
      <div ref={el} className="h-full w-full" />
    </div>
  );
});
