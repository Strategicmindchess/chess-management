/**
 * Swiss-system pairing and standings for SMC tournaments (pure functions,
 * no database). Follows the FIDE (Dutch) system in its essentials, as Lichess
 * Swiss does:
 *
 *  - Players are ranked by score, then by starting rank (rating).
 *  - Within a score group the top half meets the bottom half (1 v n/2+1, …);
 *    a player who cannot be paired in their group "floats" down to the next.
 *  - Two players never meet twice (absolute rule while any pairing exists).
 *  - Colours: each player should alternate and stay balanced; nobody gets
 *    the same colour three times running or two more of one colour than the
 *    other, if it can be avoided (two players who both *must* have the same
 *    colour are not paired together).
 *  - With an odd number of players the lowest-ranked player who has not had
 *    a bye yet gets one (worth a full point). Nobody gets two byes.
 *
 * Tie-breaks for the final standings (in order): Buchholz Cut 1, Buchholz,
 * Sonneborn-Berger, number of wins, starting rank.
 */

export type Colour = "w" | "b";

export type PairPlayer = {
  id: string;
  score: number;
  /** Starting rank: 1 = strongest. Breaks ties inside a score group. */
  seed: number;
  /** Colours of the games actually played, in order (byes not included). */
  colours: Colour[];
  opponents: Set<string>;
  hadBye: boolean;
};

export type Pairing = { white: string; black: string | null };

type Pref = { colour: Colour | null; strength: 0 | 1 | 2 | 3 }; // 3 = absolute, 2 = strong, 1 = mild

export function colourPreference(colours: Colour[]): Pref {
  if (colours.length === 0) return { colour: null, strength: 0 };
  const w = colours.filter((c) => c === "w").length;
  const diff = w - (colours.length - w);
  const last = colours[colours.length - 1];
  const prev = colours[colours.length - 2];
  if (diff >= 2 || (last === "w" && prev === "w")) return { colour: "b", strength: 3 };
  if (diff <= -2 || (last === "b" && prev === "b")) return { colour: "w", strength: 3 };
  if (diff === 1) return { colour: "b", strength: 2 };
  if (diff === -1) return { colour: "w", strength: 2 };
  return { colour: last === "w" ? "b" : "w", strength: 1 };
}

const clash = (a: PairPlayer, b: PairPlayer) => {
  const pa = colourPreference(a.colours);
  const pb = colourPreference(b.colours);
  return pa.strength === 3 && pb.strength === 3 && pa.colour === pb.colour;
};

/** Who gets white. `a` is the higher-ranked of the two. */
export function allocateColours(a: PairPlayer, b: PairPlayer, board: number): Pairing {
  const pa = colourPreference(a.colours);
  const pb = colourPreference(b.colours);
  if (!pa.colour && !pb.colour) {
    // First game for both: the higher-ranked player has white on odd boards.
    return board % 2 === 1 ? { white: a.id, black: b.id } : { white: b.id, black: a.id };
  }
  if (pa.colour && pb.colour && pa.colour !== pb.colour) {
    return pa.colour === "w" ? { white: a.id, black: b.id } : { white: b.id, black: a.id };
  }
  // Same preference (or only one has one): the stronger preference wins,
  // then the higher-ranked player.
  const aWins = pa.strength > pb.strength || (pa.strength === pb.strength && !!pa.colour);
  const winner = aWins ? a : b;
  const loser = aWins ? b : a;
  const want = (aWins ? pa.colour : pb.colour) ?? "w";
  return want === "w" ? { white: winner.id, black: loser.id } : { white: loser.id, black: winner.id };
}

const ordered = (players: PairPlayer[]) => [...players].sort((a, b) => b.score - a.score || a.seed - b.seed);

/**
 * Pair one round. `players` are the active players (withdrawn ones left out).
 * Returns pairings with the higher-placed game first; a bye has black = null.
 */
export function pairRound(players: PairPlayer[]): Pairing[] {
  if (players.length === 0) return [];
  const order = ordered(players);
  let pool = order;
  let bye: PairPlayer | null = null;

  if (pool.length % 2 === 1) {
    // Lowest-ranked player without a bye whose removal still lets everyone
    // else be paired without a repeat.
    const candidates = [...pool].reverse();
    const fresh = candidates.filter((p) => !p.hadBye);
    for (const c of fresh) {
      const rest = pool.filter((p) => p !== c);
      if (match(rest, { rematch: false, clashes: true }, 20_000)) {
        bye = c;
        break;
      }
    }
    bye ??= fresh[0] ?? candidates[0];
    pool = pool.filter((p) => p !== bye);
  }

  const pairs =
    match(pool, { rematch: false, clashes: false }, 200_000) ??
    match(pool, { rematch: false, clashes: true }, 200_000) ??
    match(pool, { rematch: true, clashes: true }, 200_000) ??
    [];

  // Board order: by the higher player's placing.
  const rank = new Map(order.map((p, i) => [p.id, i]));
  pairs.sort((x, y) => Math.min(rank.get(x[0].id)!, rank.get(x[1].id)!) - Math.min(rank.get(y[0].id)!, rank.get(y[1].id)!));
  const result = pairs.map(([x, y], i) => {
    const [hi, lo] = rank.get(x.id)! < rank.get(y.id)! ? [x, y] : [y, x];
    return allocateColours(hi, lo, i + 1);
  });
  if (bye) result.push({ white: bye.id, black: null });
  return result;
}

/**
 * Depth-first matching in Dutch preference order. The first unpaired player
 * (highest placed) tries opponents: the mirror player in the bottom half of
 * their score group first, then the rest of that half, then the rest of the
 * group, then lower groups (floating down). Returns null if no matching
 * exists within the node budget.
 */
function match(pool: PairPlayer[], rules: { rematch: boolean; clashes: boolean }, budget: number): [PairPlayer, PairPlayer][] | null {
  if (pool.length % 2 === 1) return null;
  const order = ordered(pool);
  // Score groups as they stand at the start of the round.
  const groups = new Map<number, PairPlayer[]>();
  for (const p of order) {
    const g = groups.get(p.score) ?? [];
    g.push(p);
    groups.set(p.score, g);
  }
  const index = new Map(order.map((p, i) => [p.id, i]));
  const candidatesFor = (p: PairPlayer, free: Set<string>): PairPlayer[] => {
    const g = groups.get(p.score)!;
    const i = g.indexOf(p);
    const h = Math.floor(g.length / 2);
    const inGroup: PairPlayer[] = [];
    if (i < h) {
      for (let j = i + h; j < g.length; j++) inGroup.push(g[j]);
      for (let j = i + h - 1; j >= h; j--) inGroup.push(g[j]);
      for (let j = i + 1; j < h; j++) inGroup.push(g[j]);
    } else {
      for (let j = i + 1; j < g.length; j++) inGroup.push(g[j]);
    }
    const lower = order.filter((q) => q.score < p.score || (q.score === p.score && !g.includes(q)));
    const higherLeft = order.filter((q) => q.score > p.score); // floated players still free above (rare)
    return [...inGroup, ...lower, ...higherLeft].filter((q) => q !== p && free.has(q.id));
  };

  let nodes = 0;
  const free = new Set(order.map((p) => p.id));
  const out: [PairPlayer, PairPlayer][] = [];
  const solve = (): boolean => {
    if (free.size === 0) return true;
    if (++nodes > budget) return false;
    let first: PairPlayer | undefined;
    for (const p of order) if (free.has(p.id)) { first = p; break; }
    if (!first) return true;
    free.delete(first.id);
    for (const q of candidatesFor(first, free)) {
      if (!rules.rematch && first.opponents.has(q.id)) continue;
      if (!rules.clashes && clash(first, q)) continue;
      free.delete(q.id);
      out.push([first, q]);
      if (solve()) return true;
      out.pop();
      free.add(q.id);
      if (nodes > budget) break;
    }
    free.add(first.id);
    return false;
  };
  void index;
  return solve() ? out : null;
}

// ─── Scores and standings ────────────────────────────────────────────────────

export type GameRow = { round: number; whiteId: string; blackId: string | null; result: string | null };

/** Points a result gives to white and to black. Unfinished games give nothing yet. */
export function resultPoints(result: string | null): { white: number; black: number } {
  switch (result) {
    case "1-0":
      return { white: 1, black: 0 };
    case "0-1":
      return { white: 0, black: 1 };
    case "1/2-1/2":
      return { white: 0.5, black: 0.5 };
    case "bye":
      return { white: 1, black: 0 };
    case "half":
      return { white: 0.5, black: 0 };
    default:
      return { white: 0, black: 0 };
  }
}

export type Standing = {
  id: string;
  seed: number;
  score: number;
  played: number;
  wins: number;
  buchholz: number;
  buchholzCut1: number;
  sonnebornBerger: number;
  rank: number;
  /** Per round: "W"/"L"/"D" plus opponent, "BYE", "½" or "–" (did not play). */
  rounds: { round: number; opponentId: string | null; colour: Colour | null; result: "W" | "L" | "D" | "BYE" | "HALF" | null }[];
};

export function standings(players: { id: string; seed: number }[], games: GameRow[], roundsPlayed: number): Standing[] {
  const score = new Map(players.map((p) => [p.id, 0]));
  const s = new Map<string, Standing>(
    players.map((p) => [p.id, { id: p.id, seed: p.seed, score: 0, played: 0, wins: 0, buchholz: 0, buchholzCut1: 0, sonnebornBerger: 0, rank: 0, rounds: [] }]),
  );
  for (const g of games) {
    const pts = resultPoints(g.result);
    const w = s.get(g.whiteId);
    const b = g.blackId ? s.get(g.blackId) : undefined;
    if (w) score.set(w.id, (score.get(w.id) ?? 0) + pts.white);
    if (b) score.set(b.id, (score.get(b.id) ?? 0) + pts.black);
  }
  for (const [id, sc] of score) s.get(id)!.score = sc;

  for (const g of games) {
    const w = s.get(g.whiteId);
    if (!g.blackId) {
      if (!w) continue;
      w.rounds.push({ round: g.round, opponentId: null, colour: null, result: g.result === "half" ? "HALF" : g.result === "bye" ? "BYE" : null });
      continue;
    }
    const b = s.get(g.blackId);
    const pts = resultPoints(g.result);
    const finished = g.result !== null;
    const wr = !finished ? null : pts.white === 1 ? "W" : pts.white === 0.5 ? "D" : "L";
    const br = !finished ? null : pts.black === 1 ? "W" : pts.black === 0.5 ? "D" : "L";
    // (Either player may be gone: their account was deleted. The other keeps the game.)
    w?.rounds.push({ round: g.round, opponentId: g.blackId, colour: "w", result: wr });
    b?.rounds.push({ round: g.round, opponentId: g.whiteId, colour: "b", result: br });
    if (finished) {
      if (w) w.played++;
      if (b) b.played++;
      if (w && wr === "W") w.wins++;
      if (b && br === "W") b.wins++;
    }
  }

  for (const st of s.values()) {
    const opp = st.rounds.filter((r) => r.opponentId && r.result && s.has(r.opponentId)).map((r) => ({ score: s.get(r.opponentId!)!.score, res: r.result }));
    const scores = opp.map((o) => o.score);
    st.buchholz = scores.reduce((a, x) => a + x, 0);
    st.buchholzCut1 = scores.length > 1 ? st.buchholz - Math.min(...scores) : st.buchholz;
    st.sonnebornBerger = opp.reduce((a, o) => a + (o.res === "W" ? o.score : o.res === "D" ? o.score / 2 : 0), 0);
    st.rounds.sort((a, b) => a.round - b.round);
  }
  void roundsPlayed;
  const list = [...s.values()].sort(
    (a, b) =>
      b.score - a.score ||
      b.buchholzCut1 - a.buchholzCut1 ||
      b.buchholz - a.buchholz ||
      b.sonnebornBerger - a.sonnebornBerger ||
      b.wins - a.wins ||
      a.seed - b.seed,
  );
  list.forEach((x, i) => (x.rank = i + 1));
  return list;
}

/** Inputs for the next round's pairing, from the games so far. */
export function pairingInput(players: { id: string; seed: number }[], games: GameRow[]): PairPlayer[] {
  const st = new Map(standings(players, games, 0).map((x) => [x.id, x]));
  return players.map((p) => {
    const mine = games.filter((g) => g.whiteId === p.id || g.blackId === p.id).sort((a, b) => a.round - b.round);
    return {
      id: p.id,
      seed: p.seed,
      score: st.get(p.id)?.score ?? 0,
      colours: mine.filter((g) => g.blackId).map((g) => (g.whiteId === p.id ? "w" : "b")),
      opponents: new Set(mine.filter((g) => g.blackId).map((g) => (g.whiteId === p.id ? g.blackId! : g.whiteId))),
      // Only a pairing bye (a full point) counts; a late-join half point does not.
      hadBye: mine.some((g) => !g.blackId && g.result === "bye"),
    };
  });
}

/** Leaderboard points for a finished tournament: proportional, e.g. 4/5 of 15 = 12. */
export function leaderboardPoints(score: number, rounds: number, maxPoints: number) {
  if (rounds <= 0) return 0;
  return Math.round((Math.max(0, Math.min(score, rounds)) / rounds) * maxPoints);
}
