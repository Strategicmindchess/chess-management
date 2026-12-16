import "server-only";

/**
 * Lichess games for the classroom mini tournament.
 *  - A game is an open challenge limited to the two players (no OAuth token
 *    needed, so no Lichess secrets are stored): POST /api/challenge/open
 *    with users=white,black (the first username gets white).
 *  - Results come back from GET /game/export/{id} (JSON, PGN included).
 * Lichess asks for one request at a time and a one-minute pause after a 429,
 * so every call goes through a single queue with a shared back-off.
 */

const BASE = (process.env.LICHESS_BASE_URL || "https://lichess.org").replace(/\/$/, "");
const HEADERS = { "User-Agent": "SMC-Classroom (+https://smchess.in)", Accept: "application/json" };

let queue: Promise<unknown> = Promise.resolve();
let backoffUntil = 0;

export class LichessUnavailable extends Error {}

function enqueue<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  return enqueue(async () => {
    if (Date.now() < backoffUntil) {
      throw new LichessUnavailable(`Lichess asked us to slow down. Try again in ${Math.ceil((backoffUntil - Date.now()) / 1000)}s.`);
    }
    let res: Response;
    try {
      res = await fetch(BASE + path, {
        ...init,
        headers: { ...HEADERS, ...(init.headers ?? {}) },
        signal: AbortSignal.timeout(10_000),
        cache: "no-store",
      });
    } catch {
      throw new LichessUnavailable("Lichess could not be reached. Try again, or enter the result by hand.");
    }
    if (res.status === 429) {
      backoffUntil = Date.now() + 60_000;
      throw new LichessUnavailable("Lichess asked us to slow down. Try again in a minute.");
    }
    if (res.status >= 500) throw new LichessUnavailable(`Lichess is having trouble (error ${res.status}). Try again shortly.`);
    return res;
  });
}

export type CreatedGame = { id: string; url: string; urlWhite: string; urlBlack: string };

/** Creates a casual game only these two Lichess users can join. */
export async function createClassGame(opts: {
  white: string;
  black: string;
  limitSec: number;
  incrementSec: number;
  name: string;
}): Promise<CreatedGame> {
  const body = new URLSearchParams({
    "clock.limit": String(opts.limitSec),
    "clock.increment": String(opts.incrementSec),
    rated: "false",
    name: opts.name.slice(0, 30),
    users: `${opts.white},${opts.black}`,
    rules: "noRematch",
    expiresAt: String(Date.now() + 3 * 60 * 60 * 1000),
  });
  const res = await call("/api/challenge/open", {
    method: "POST",
    body,
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
  });
  const json = (await res.json().catch(() => null)) as Partial<CreatedGame> & { error?: string } | null;
  if (!res.ok || !json?.id) {
    throw new LichessUnavailable(json?.error ? `Lichess: ${json.error}` : `Lichess refused the game (error ${res.status}).`);
  }
  return {
    id: json.id,
    url: json.url ?? `${BASE}/${json.id}`,
    urlWhite: json.urlWhite ?? `${BASE}/${json.id}?color=white`,
    urlBlack: json.urlBlack ?? `${BASE}/${json.id}?color=black`,
  };
}

export type GameOutcome =
  | { state: "waiting" }
  | { state: "playing" }
  | { state: "aborted"; reason: string }
  | { state: "finished"; result: "1-0" | "0-1" | "1/2-1/2"; pgn: string | null; white: string | null; black: string | null };

const DRAWN = new Set(["draw", "stalemate", "insufficientMaterialClaim"]);
const ABORTED = new Set(["aborted", "noStart"]);

/** Reads a game back from Lichess. A challenge nobody has accepted yet is "waiting". */
export async function fetchGameOutcome(gameId: string): Promise<GameOutcome> {
  const res = await call(`/game/export/${encodeURIComponent(gameId)}?pgnInJson=true&clocks=false&evals=false`);
  if (res.status === 404) return { state: "waiting" };
  if (!res.ok) throw new LichessUnavailable(`Lichess error ${res.status} while reading the game.`);
  const g = (await res.json().catch(() => null)) as {
    status?: string;
    winner?: "white" | "black";
    pgn?: string;
    players?: { white?: { user?: { id?: string } }; black?: { user?: { id?: string } } };
  } | null;
  if (!g?.status) return { state: "waiting" };
  if (g.status === "created") return { state: "waiting" };
  if (g.status === "started") return { state: "playing" };
  if (ABORTED.has(g.status)) return { state: "aborted", reason: g.status === "noStart" ? "Nobody moved in time" : "Game aborted" };
  const result = g.winner === "white" ? "1-0" : g.winner === "black" ? "0-1" : DRAWN.has(g.status) || !g.winner ? "1/2-1/2" : "1/2-1/2";
  return {
    state: "finished",
    result,
    pgn: g.pgn ?? null,
    white: g.players?.white?.user?.id ?? null,
    black: g.players?.black?.user?.id ?? null,
  };
}

export const TIME_CONTROLS: Record<string, { limitSec: number; incrementSec: number }> = {
  "3+0": { limitSec: 180, incrementSec: 0 },
  "3+2": { limitSec: 180, incrementSec: 2 },
  "5+0": { limitSec: 300, incrementSec: 0 },
};
