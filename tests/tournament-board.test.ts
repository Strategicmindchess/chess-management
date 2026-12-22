import { describe, expect, it } from "vitest";
import { Chess } from "chess.js";
import { material } from "@/components/chess/pieces";
import { GameLine } from "@/components/tournaments/game-line";
import { standings, type GameRow } from "@/lib/tournaments/swiss";
import { pgnFromSan } from "@/lib/tournaments/game-logic";

const none = { p: 0, n: 0, b: 0, r: 0, q: 0 };

describe("Captured pieces and who is ahead", () => {
  it("nothing taken at the start", () => {
    expect(material(new Chess().fen())).toEqual({ white: { taken: none, ahead: 0 }, black: { taken: none, ahead: 0 } });
  });

  it("a pawn up is +1 with one pawn, for that side only", () => {
    const c = new Chess();
    for (const m of ["e4", "d5", "exd5"]) c.move(m);
    const m = material(c.fen());
    expect(m.white).toEqual({ taken: { ...none, p: 1 }, ahead: 1 });
    expect(m.black).toEqual({ taken: none, ahead: 0 });
  });

  it("counts the exchange, and level trades as level", () => {
    // White has taken a rook, Black a knight: White is 2 ahead.
    expect(material("1nbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/R1BQKBNR w KQk - 0 1").white).toEqual({ taken: { ...none, r: 1 }, ahead: 2 });
    const level = material("rnb1kbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1");
    expect([level.white.ahead, level.black.ahead, level.white.taken.q, level.black.taken.q]).toEqual([0, 0, 1, 1]);
  });

  it("a promoted pawn is not shown as captured", () => {
    // White promoted a pawn: two queens, seven pawns. Black lost nothing but is 8 behind.
    const m = material("rnbqkbnr/pppppppp/8/8/8/Q7/PPPPPPP1/RNBQKBNR w KQkq - 0 1");
    expect(m.black.taken).toEqual(none);
    expect(m.white.ahead).toBe(8);
  });
});

describe("The game's moves on the screen", () => {
  it("gives the same position and legal moves as chess.js, forwards, back and after a changed move", () => {
    let s = 7;
    const rnd = (n: number) => (s = (s * 1103515245 + 12345) % 2147483648) % n;
    const line = new GameLine();
    for (let game = 0; game < 6; game++) {
      const c = new Chess();
      const moves: string[] = [];
      for (let i = 0; i < 90 && !c.isGameOver(); i++) {
        const all = c.moves({ verbose: true });
        const m = all[rnd(all.length)];
        c.move(m);
        moves.push(m.from + m.to + (m.promotion ?? ""));
        const seen = line.look(moves, true);
        expect(seen.fen).toBe(c.fen());
        const want = new Set(c.moves({ verbose: true }).map((x) => x.from + x.to));
        const got = new Set([...seen.dests].flatMap(([from, tos]) => tos.map((t) => from + t)));
        expect(got).toEqual(want);
        if (i % 9 === 8) {
          const back = new Chess();
          for (const u of moves.slice(0, -4)) back.move({ from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] });
          expect(line.look(moves.slice(0, -4), false).fen).toBe(back.fen());
        }
      }
      expect(line.look(moves, false).san).toEqual(c.history());
    }
  });

  it("the PGN made from the kept move list replays to the same position", () => {
    const c = new Chess();
    for (const m of ["e4", "e5", "Nf3", "Nc6", "Bb5", "a6", "Bxc6", "dxc6", "O-O"]) c.move(m);
    const again = new Chess();
    again.loadPgn(pgnFromSan(c.history(), { White: "A", Black: "B", Result: "1-0" }));
    expect(again.fen()).toBe(c.fen());
  });
});

describe("Standings when a player's account was removed", () => {
  it("the opponents keep their results", () => {
    const players = [{ id: "a", seed: 1 }, { id: "b", seed: 2 }];
    const games: GameRow[] = [
      { round: 1, whiteId: "a", blackId: "gone", result: "1-0" },
      { round: 1, whiteId: "b", blackId: null, result: "bye" },
      { round: 2, whiteId: "gone", blackId: "b", result: "1/2-1/2" },
    ];
    const s = standings(players, games, 2);
    expect(s.map((x) => [x.id, x.score, x.played, x.rounds.length])).toEqual([["b", 1.5, 1, 2], ["a", 1, 1, 1]]);
    expect(s.every((x) => Number.isFinite(x.buchholz))).toBe(true);
  });
});
