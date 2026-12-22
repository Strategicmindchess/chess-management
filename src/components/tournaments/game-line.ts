import { Chess, type Square } from "chess.js";
import type { Key } from "chessground/types";

const FILES = "abcdefgh";
/** chess.js keeps squares as 0x88 numbers inside. */
const squareName = (i: number) => (FILES[i & 15] + (8 - (i >> 4))) as Key;

/**
 * The moves of one game, kept on a chess.js board and moved forwards or back
 * by only the moves that differ. (Replaying a long game from the start for
 * every move makes phones stutter.)
 */
export class GameLine {
  private chess = new Chess();
  private moves: string[] = [];
  private sans: string[] = [];

  private goto(moves: string[]) {
    let k = 0;
    while (k < this.moves.length && k < moves.length && this.moves[k] === moves[k]) k++;
    while (this.moves.length > k) {
      this.chess.undo();
      this.moves.pop();
      this.sans.pop();
    }
    for (; k < moves.length; k++) {
      const m = moves[k];
      try {
        this.sans.push(this.chess.move({ from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] }).san);
        this.moves.push(m);
      } catch {
        break; // never happens with moves the server accepted
      }
    }
  }

  /** The position after these moves; legal moves only when asked (they cost the most). */
  look(moves: string[], withMoves: boolean) {
    this.goto(moves);
    return { fen: this.chess.fen(), check: this.chess.inCheck(), san: [...this.sans], dests: withMoves ? this.dests() : new Map<Key, Key[]>() };
  }

  pieceAt(moves: string[], square: string) {
    this.goto(moves);
    return this.chess.get(square as Square) ?? null;
  }

  private dests() {
    const out = new Map<Key, Key[]>();
    const add = (from: Key, to: Key) => {
      const list = out.get(from);
      if (!list) out.set(from, [to]);
      else if (!list.includes(to)) list.push(to);
    };
    // chess.js's own fast generator (its public one is ~40 times slower, as it also writes every move out in words).
    const fast = (this.chess as unknown as { _moves?: (o: { legal: boolean }) => { from: number; to: number }[] })._moves;
    if (typeof fast === "function") for (const m of fast.call(this.chess, { legal: true })) add(squareName(m.from), squareName(m.to));
    else for (const m of this.chess.moves({ verbose: true })) add(m.from as Key, m.to as Key);
    return out;
  }
}
