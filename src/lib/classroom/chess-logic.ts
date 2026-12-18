import { Chess } from "chess.js";

/** UCI ("e2e4", "e7e8q") → chess.js move input. */
export const uciParts = (uci: string) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

/** Is this FEN a legal position chess.js can play from? Returns an error message if not. */
export function checkFen(fen: string): string | null {
  try {
    new Chess(fen);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message.replace(/^Invalid FEN: /i, "") : "Invalid position.";
  }
}

/** Plays a line of UCI moves; null if any move is illegal. */
export function playLine(fen: string, line: string[]): { fen: string; sans: string[]; mate: boolean } | null {
  let c: Chess;
  try {
    c = new Chess(fen);
  } catch {
    return null;
  }
  const sans: string[] = [];
  for (const m of line) {
    if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(m)) return null;
    try {
      sans.push(c.move(uciParts(m)).san);
    } catch {
      return null;
    }
  }
  return { fen: c.fen(), sans, mate: c.isCheckmate() };
}

/** Same position: pieces, side to move, castling rights and en-passant square (clocks ignored). */
export const samePosition = (a: string, b: string) => a.split(" ").slice(0, 4).join(" ") === b.split(" ").slice(0, 4).join(" ");

/** Turn typed SAN/UCI ("Qh5+ Kg8 Qh7#" or "d1h5 g7g8") into a UCI line, checking legality. */
export function parseLine(fen: string, text: string): { line: string[]; sans: string[] } | { error: string } {
  const tokens = text
    .replace(/\d+\.(\.\.)?/g, " ")
    .split(/[\s,]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  if (tokens.length === 0) return { error: "Type at least one move." };
  let c: Chess;
  try {
    c = new Chess(fen);
  } catch {
    return { error: "The position is not valid." };
  }
  const line: string[] = [];
  const sans: string[] = [];
  for (const t of tokens) {
    try {
      const mv = /^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(t) ? c.move(uciParts(t.toLowerCase())) : c.move(t);
      line.push(mv.from + mv.to + (mv.promotion ?? ""));
      sans.push(mv.san);
    } catch {
      return { error: `"${t}" is not a legal move here.` };
    }
  }
  return { line, sans };
}

/**
 * Live Board check: the student's line is correct when it is legal and reaches
 * the same position as one of the accepted lines (so a different move order
 * that transposes still counts), or when both lines deliver checkmate in the
 * same number of moves. Never a plain string comparison.
 */
export function matchAnswer(fen: string, studentLine: string[], answers: string[][]): { legal: boolean; correct: boolean; sans: string[] } {
  const mine = playLine(fen, studentLine);
  if (!mine || studentLine.length === 0) return { legal: false, correct: false, sans: [] };
  for (const ans of answers) {
    const target = playLine(fen, ans);
    if (!target) continue;
    if (samePosition(target.fen, mine.fen)) return { legal: true, correct: true, sans: mine.sans };
    if (target.mate && mine.mate && ans.length === studentLine.length) return { legal: true, correct: true, sans: mine.sans };
  }
  return { legal: true, correct: false, sans: mine.sans };
}

/**
 * Live Board, one move at a time: the student plays only their own side and
 * the other side's moves come from the coach's accepted lines. If the
 * student's moves so far reach the same position as the start of an accepted
 * line that goes on, this is the opponent's reply from that line (and whether
 * the line is then complete). null when no accepted line continues from here.
 */
export function liveReply(fen: string, studentLine: string[], answers: string[][]): { reply: string; complete: boolean } | null {
  const mine = playLine(fen, studentLine);
  if (!mine || studentLine.length === 0) return null;
  for (const ans of answers) {
    if (ans.length <= studentLine.length) continue;
    const head = playLine(fen, ans.slice(0, studentLine.length));
    if (!head || !samePosition(head.fen, mine.fen)) continue;
    const reply = ans[studentLine.length];
    if (!playLine(mine.fen, [reply])) continue;
    return { reply, complete: studentLine.length + 1 >= ans.length };
  }
  return null;
}

/**
 * Puzzle bank move check (same rule as the SMC Puzzles page): the expected
 * move, or any move that checkmates. `moves` is the Lichess line, setup move
 * first; `movesPlayed` counts the student's moves already made.
 */
export function checkPuzzleMove(
  fen: string,
  moves: string[],
  movesPlayed: number,
  uci: string,
): { result: "wrong" } | { result: "correct"; reply: string | null; done: boolean } {
  const idx = 1 + 2 * movesPlayed;
  if (idx >= moves.length) return { result: "wrong" };
  const c = new Chess(fen);
  for (let i = 0; i < idx; i++) c.move(uciParts(moves[i]));
  let played;
  try {
    played = c.move(uciParts(uci));
  } catch {
    return { result: "wrong" };
  }
  const lan = played.from + played.to + (played.promotion ?? "");
  const expected = moves[idx];
  if (lan === expected.slice(0, 4) + (expected[4] ?? "") || c.isCheckmate()) {
    const done = c.isCheckmate() || idx + 1 >= moves.length;
    return { result: "correct", reply: done ? null : moves[idx + 1], done };
  }
  return { result: "wrong" };
}

// ─── Swiss pairing (shared by the Lichess tournament and Puzzle Royale) ─────

export type SwissPlayer = { id: string; score: number; seed: number; whites: number; blacks: number; hadBye: boolean };
export type SwissPair = { white: string; black: string | null };

/**
 * Pairs players by score (then seed), avoiding repeat opponents where
 * possible. With an odd number, the lowest-placed player who has not had a
 * bye yet sits out (scores as a win).
 */
export function swissPairings(players: SwissPlayer[], played: Set<string>): SwissPair[] {
  const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const order = [...players].sort((a, b) => b.score - a.score || a.seed - b.seed);
  let bye: SwissPair | null = null;
  let pool = order;

  if (pool.length % 2 === 1) {
    const byeIdx = [...pool].reverse().findIndex((p) => !p.hadBye);
    const pick = byeIdx === -1 ? pool[pool.length - 1] : pool[pool.length - 1 - byeIdx];
    bye = { white: pick.id, black: null };
    pool = pool.filter((p) => p !== pick);
  }

  // Depth-first: pair the top player with the highest-placed opponent not met yet.
  const solve = (rest: SwissPlayer[], acc: [SwissPlayer, SwissPlayer][], allowRepeat: boolean): [SwissPlayer, SwissPlayer][] | null => {
    if (rest.length === 0) return acc;
    const [first, ...others] = rest;
    for (let i = 0; i < others.length; i++) {
      if (!allowRepeat && played.has(key(first.id, others[i].id))) continue;
      const found = solve([...others.slice(0, i), ...others.slice(i + 1)], [...acc, [first, others[i]]], allowRepeat);
      if (found) return found;
    }
    return null;
  };
  const matched = (pool.length <= 16 ? solve(pool, [], false) : null) ?? solve(pool, [], true) ?? [];

  const pairs: SwissPair[] = [];
  for (const [a, b] of matched) {
    // Give white to whoever has had it less.
    const aWhite = a.whites - a.blacks < b.whites - b.blacks || (a.whites - a.blacks === b.whites - b.blacks && a.seed < b.seed);
    pairs.push(aWhite ? { white: a.id, black: b.id } : { white: b.id, black: a.id });
  }
  if (bye) pairs.push(bye);
  return pairs;
}
