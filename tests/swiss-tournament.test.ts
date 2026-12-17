import { describe, expect, it } from "vitest";
import { leaderboardPoints, pairingInput, pairRound, standings, type GameRow } from "@/lib/tournaments/swiss";
import { applyMove, checkFlag, clocksAt, FIRST_MOVE_MS, timeoutResult, replay } from "@/lib/tournaments/game-logic";

/** Plays a whole Swiss event with random results and returns its games. */
function simulate(n: number, rounds: number, seed = 1) {
  let s = seed;
  const rnd = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  const players = Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, seed: i + 1 }));
  const games: GameRow[] = [];
  for (let r = 1; r <= rounds; r++) {
    const pairs = pairRound(pairingInput(players, games));
    for (const p of pairs) {
      if (!p.black) {
        games.push({ round: r, whiteId: p.white, blackId: null, result: "bye" });
        continue;
      }
      const x = rnd();
      // The stronger (lower seed) player wins more often.
      const ws = Number(p.white.slice(1));
      const bs = Number(p.black.slice(1));
      const favour = ws < bs ? 0.6 : 0.4;
      games.push({ round: r, whiteId: p.white, blackId: p.black, result: x < favour * 0.85 ? "1-0" : x < 0.85 ? "0-1" : "1/2-1/2" });
    }
  }
  return { players, games };
}

describe("Swiss pairing", () => {
  it("round 1 pairs top half against bottom half with alternating colours", () => {
    const players = Array.from({ length: 8 }, (_, i) => ({ id: `p${i + 1}`, seed: i + 1 }));
    const pairs = pairRound(pairingInput(players, []));
    expect(pairs).toEqual([
      { white: "p1", black: "p5" },
      { white: "p6", black: "p2" },
      { white: "p3", black: "p7" },
      { white: "p8", black: "p4" },
    ]);
  });

  for (const n of [2, 3, 5, 6, 7, 8, 9, 10, 13, 16, 21, 32, 45]) {
    // Swiss is meant for more players than rounds; tiny fields are capped
    // (the service plays at most ceil(n/2)+1 rounds, and n-1 for 2-4 players).
    const rounds = n <= 4 ? n - 1 : Math.min(7, Math.ceil(n / 2) + 1);
    for (const seed of [1, 7, 42]) {
      it(`${n} players, ${rounds} rounds (seed ${seed}): everyone plays each round, no rematches, fair byes and colours`, () => {
        const { players, games } = simulate(n, rounds, seed);
        for (let r = 1; r <= rounds; r++) {
          const ids = games.filter((g) => g.round === r).flatMap((g) => [g.whiteId, g.blackId].filter(Boolean));
          expect(new Set(ids).size).toBe(n);
          expect(ids.length).toBe(n);
        }
        const met = new Set<string>();
        for (const g of games.filter((x) => x.blackId)) {
          const k = [g.whiteId, g.blackId].sort().join("|");
          expect(met.has(k)).toBe(false);
          met.add(k);
        }
        for (const p of players) {
          const byes = games.filter((g) => g.whiteId === p.id && !g.blackId).length;
          expect(byes).toBeLessThanOrEqual(1);
          const mine = games.filter((g) => g.blackId && (g.whiteId === p.id || g.blackId === p.id));
          const w = mine.filter((g) => g.whiteId === p.id).length;
          expect(Math.abs(w - (mine.length - w))).toBeLessThanOrEqual(2);
        }
      });
    }
  }

  it("standings use score, then Buchholz Cut 1, Buchholz, Sonneborn-Berger", () => {
    const players = ["a", "b", "c", "d"].map((id, i) => ({ id, seed: i + 1 }));
    const games: GameRow[] = [
      { round: 1, whiteId: "a", blackId: "c", result: "1-0" },
      { round: 1, whiteId: "d", blackId: "b", result: "0-1" },
      { round: 2, whiteId: "b", blackId: "a", result: "1/2-1/2" },
      { round: 2, whiteId: "c", blackId: "d", result: "1-0" },
    ];
    const st = standings(players, games, 2);
    expect(st.map((s) => [s.id, s.score])).toEqual([["a", 1.5], ["b", 1.5], ["c", 1], ["d", 0]]);
    // a met c (1) and b (1.5) = 2.5; b met d (0) and a (1.5) = 1.5
    expect(st[0].buchholz).toBe(2.5);
    expect(st[1].buchholz).toBe(1.5);
  });

  it("leaderboard points are proportional to the score", () => {
    expect(leaderboardPoints(4, 5, 15)).toBe(12);
    expect(leaderboardPoints(5, 5, 15)).toBe(15);
    expect(leaderboardPoints(0, 5, 15)).toBe(0);
    expect(leaderboardPoints(3.5, 7, 10)).toBe(5);
    expect(leaderboardPoints(2.5, 5, 15)).toBe(8); // 7.5 rounds up
  });
});

describe("Game clocks and rules", () => {
  const T0 = 1_000_000;
  const inc = 1000;
  const fresh = { moves: [] as string[], whiteMs: 180_000, blackMs: 180_000, turnStartedAt: T0 };

  it("clocks start only after both first moves; increment is added after each move", () => {
    const m1 = applyMove(fresh, "e2e4", T0 + 5000, inc);
    if (!m1.ok) throw new Error(m1.error);
    expect(m1.whiteMs).toBe(180_000);
    const m2 = applyMove({ ...fresh, ...m1 }, "e7e5", T0 + 9000, inc);
    if (!m2.ok) throw new Error(m2.error);
    expect(m2.blackMs).toBe(180_000);
    // White thinks 10 s: 180 − 10 + 1 = 171 s.
    const m3 = applyMove({ ...fresh, ...m2 }, "g1f3", m2.turnStartedAt + 10_000, inc);
    if (!m3.ok) throw new Error(m3.error);
    expect(m3.whiteMs).toBe(171_000);
    expect(clocksAt({ ...fresh, ...m3 }, m3.turnStartedAt + 4000)).toEqual({ whiteMs: 171_000, blackMs: 176_000, running: "black" });
  });

  it("missing the first move loses (no-show)", () => {
    expect(checkFlag(fresh, T0 + FIRST_MOVE_MS - 1)).toBeNull();
    expect(checkFlag(fresh, T0 + FIRST_MOVE_MS)).toEqual({ result: "0-1", reason: "noshow" });
  });

  it("flagging loses, but is a draw if the opponent cannot mate", () => {
    const g = { moves: ["e2e4", "e7e5"], whiteMs: 1000, blackMs: 1000, turnStartedAt: T0 };
    expect(checkFlag(g, T0 + 999)).toBeNull();
    expect(checkFlag(g, T0 + 1000)).toEqual({ result: "0-1", reason: "timeout" });
    const late = applyMove(g, "g1f3", T0 + 1500, inc);
    expect(late.ok).toBe(false);
    // Lone king can't win on time.
    const c = replay([]);
    c.load("8/8/8/4k3/8/8/8/4K2Q b - - 0 1");
    expect(timeoutResult(c, "white", "timeout")).toEqual({ result: "1/2-1/2", reason: "insufficient" });
  });

  it("detects checkmate and refuses illegal moves", () => {
    let g = { ...fresh };
    for (const m of ["f2f3", "e7e5", "g2g4"]) {
      const r = applyMove(g, m, g.turnStartedAt + 100, inc);
      if (!r.ok) throw new Error(r.error);
      g = { ...g, ...r };
    }
    expect(applyMove(g, "a1a5", g.turnStartedAt + 100, inc).ok).toBe(false);
    const mate = applyMove(g, "d8h4", g.turnStartedAt + 100, inc);
    expect(mate.ok && mate.end).toEqual({ result: "0-1", reason: "checkmate" });
  });
});
