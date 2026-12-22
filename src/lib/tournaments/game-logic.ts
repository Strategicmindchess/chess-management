/**
 * Rules for a tournament game on the SMC board (pure, no database).
 *
 * Clocks work like Lichess:
 *  - Each side has a "first move" window (FIRST_MOVE_MS). The clocks only
 *    start once both players have made their first move. Missing the first
 *    move loses the game (no-show), and the player leaves the tournament.
 *  - From the third ply on, the side to move is on the clock. After a move
 *    the increment is added to the mover's clock.
 *  - A player whose clock reaches zero loses, unless the opponent cannot
 *    possibly checkmate (lone king, or king and one minor piece): then the
 *    game is a draw.
 *
 * The server is the referee: every move is checked with chess.js against the
 * full move list, and the clocks are worked out from the server time.
 */
import { Chess } from "chess.js";

export const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
export const FIRST_MOVE_MS = 60_000;

export type Side = "white" | "black";
export type EndReason =
  | "checkmate"
  | "resign"
  | "timeout"
  | "stalemate"
  | "agreement"
  | "insufficient"
  | "repetition"
  | "fifty"
  | "noshow"
  | "admin";

export type GameEnd = { result: "1-0" | "0-1" | "1/2-1/2"; reason: EndReason };

export type ClockGame = {
  moves: string[];
  whiteMs: number;
  blackMs: number;
  /** ms since epoch */
  turnStartedAt: number;
};

const uciParts = (uci: string) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.length > 4 ? uci[4] : undefined });

export const sideToMove = (plies: number): Side => (plies % 2 === 0 ? "white" : "black");
export const other = (s: Side): Side => (s === "white" ? "black" : "white");

export function parseTimeControl(tc: string): { limitSec: number; incrementSec: number } | null {
  const m = /^(\d{1,3})\+(\d{1,2})$/.exec(tc.trim());
  if (!m) return null;
  const minutes = Number(m[1]);
  const inc = Number(m[2]);
  if (minutes < 1 || minutes > 180 || inc > 60) return null;
  return { limitSec: minutes * 60, incrementSec: inc };
}

/** Clock readings now. `running` is the side whose clock is ticking, if any. */
export function clocksAt(g: ClockGame, now: number): { whiteMs: number; blackMs: number; running: Side | null } {
  const plies = g.moves.length;
  if (plies < 2) return { whiteMs: g.whiteMs, blackMs: g.blackMs, running: null };
  const side = sideToMove(plies);
  const used = Math.max(0, now - g.turnStartedAt);
  return side === "white"
    ? { whiteMs: Math.max(0, g.whiteMs - used), blackMs: g.blackMs, running: "white" }
    : { whiteMs: g.whiteMs, blackMs: Math.max(0, g.blackMs - used), running: "black" };
}

/** Deadline for the first move of the side to move (only in the first two plies). */
export function firstMoveDeadline(g: ClockGame): number | null {
  return g.moves.length < 2 ? g.turnStartedAt + FIRST_MOVE_MS : null;
}

/** Replays a game from the start; throws if any move is illegal. */
export function replay(moves: string[]): Chess {
  const c = new Chess(START_FEN);
  for (const m of moves) c.move(uciParts(m));
  return c;
}

/** True if this side has only a king, or a king and a single bishop or knight. */
export function cannotMate(c: Chess, side: Side): boolean {
  const colour = side === "white" ? "w" : "b";
  const pieces = c.board().flat().filter((p): p is NonNullable<typeof p> => !!p && p.color === colour && p.type !== "k");
  if (pieces.length === 0) return true;
  return pieces.length === 1 && (pieces[0].type === "b" || pieces[0].type === "n");
}

/** Result when `loser`'s clock ran out (or they failed to move in time). */
export function timeoutResult(c: Chess, loser: Side, reason: "timeout" | "noshow"): GameEnd {
  if (reason === "timeout" && cannotMate(c, other(loser))) return { result: "1/2-1/2", reason: "insufficient" };
  return { result: loser === "white" ? "0-1" : "1-0", reason };
}

/** Has the side to move run out of time (or missed the first-move window)? */
export function checkFlag(g: ClockGame, now: number): GameEnd | null {
  const side = sideToMove(g.moves.length);
  const deadline = firstMoveDeadline(g);
  if (deadline !== null) {
    if (now < deadline) return null;
    return timeoutResult(replay(g.moves), side, "noshow");
  }
  const clocks = clocksAt(g, now);
  const left = side === "white" ? clocks.whiteMs : clocks.blackMs;
  if (left > 0) return null;
  return timeoutResult(replay(g.moves), side, "timeout");
}

/** How the position itself ends the game, if it does. */
export function positionEnd(c: Chess): GameEnd | null {
  if (c.isCheckmate()) return { result: c.turn() === "w" ? "0-1" : "1-0", reason: "checkmate" };
  if (c.isStalemate()) return { result: "1/2-1/2", reason: "stalemate" };
  if (c.isInsufficientMaterial()) return { result: "1/2-1/2", reason: "insufficient" };
  if (c.isThreefoldRepetition()) return { result: "1/2-1/2", reason: "repetition" };
  if (c.isDrawByFiftyMoves()) return { result: "1/2-1/2", reason: "fifty" };
  return null;
}

export type MoveOutcome =
  | { ok: false; error: string; flagged?: GameEnd }
  | { ok: true; moves: string[]; fen: string; san: string; whiteMs: number; blackMs: number; turnStartedAt: number; end: GameEnd | null };

/**
 * Plays `uci` for the side to move at time `now`. If that side's time had
 * already run out, the move is refused and `flagged` says how the game ends.
 * `position` is the game's position if the caller already has it set up (it
 * saves replaying the whole game); a legal move is played on it.
 */
export function applyMove(g: ClockGame, uci: string, now: number, incrementMs: number, position?: Chess): MoveOutcome {
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) return { ok: false, error: "Invalid move." };
  const flag = checkFlag(g, now);
  if (flag) return { ok: false, error: "Time is up.", flagged: flag };
  const c = position ?? replay(g.moves);
  let san: string;
  try {
    san = c.move(uciParts(uci)).san;
  } catch {
    return { ok: false, error: "That move isn't legal." };
  }
  const plies = g.moves.length;
  const mover = sideToMove(plies);
  let whiteMs = g.whiteMs;
  let blackMs = g.blackMs;
  if (plies >= 2) {
    const clocks = clocksAt(g, now);
    if (mover === "white") whiteMs = clocks.whiteMs + incrementMs;
    else blackMs = clocks.blackMs + incrementMs;
  }
  return {
    ok: true,
    moves: [...g.moves, uci],
    fen: c.fen(),
    san,
    whiteMs,
    blackMs,
    turnStartedAt: now,
    end: positionEnd(c),
  };
}

/** SAN list for display (move list / PGN). */
export function sanList(moves: string[]): string[] {
  const c = new Chess(START_FEN);
  const out: string[] = [];
  for (const m of moves) {
    try {
      out.push(c.move(uciParts(m)).san);
    } catch {
      break;
    }
  }
  return out;
}

export function toPgn(moves: string[], headers: Record<string, string>): string {
  return pgnFromSan(sanList(moves), headers);
}

export function pgnFromSan(sans: string[], headers: Record<string, string>): string {
  const head = Object.entries(headers).map(([k, v]) => `[${k} "${v.replace(/"/g, "'")}"]`).join("\n");
  const body = sans.map((s, i) => (i % 2 === 0 ? `${i / 2 + 1}. ${s}` : s)).join(" ");
  return `${head}\n\n${body} ${headers.Result ?? "*"}\n`;
}
