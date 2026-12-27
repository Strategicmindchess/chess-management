import "server-only";

import type { Chess } from "chess.js";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { notify, onRemoteGameChange } from "@/lib/tournaments/live";
import { clocksAt, FIRST_MOVE_MS, firstMoveDeadline, pgnFromSan, replay, sanList, type Side } from "@/lib/tournaments/game-logic";

/**
 * Games being played, kept in this server's memory.
 *
 * The database can be far away (each query may take a few hundred
 * milliseconds), so a move is checked and shown to both players from memory
 * straight away, and written to the database right behind it. Writes for one
 * game go in order and are guarded by the game's version number: if another
 * server changed the game first, our write is refused, the real state is
 * loaded and pushed to the screens, and the move is tried again on it.
 */

export type GameRowDb = Prisma.SwissGameGetPayload<object>;
export type GamePatch = Partial<Omit<GameRowDb, "id" | "tournamentId" | "round" | "board" | "whiteId" | "blackId" | "version">>;

export type GamePlayer = { id: string; userId: string | null; name: string; role: string; rating: number };
type GameMeta = {
  white: GamePlayer;
  black: GamePlayer;
  tournament: { id: string; name: string; kind: string; timeControl: string; incrementSec: number; limitSec: number; rounds: number; startsAt: Date };
};

export type HotGame = {
  row: GameRowDb;
  meta: GameMeta;
  /** Rises when the state was replaced by the database's; older writes are dropped. */
  epoch: number;
  /** The writes to the database, one after the other. */
  chain: Promise<unknown>;
  position: { chess: Chess; san: string[]; moves: string } | null;
  usedAt: number;
  checkedAt: number;
  /** When a player last did something on this server (0 = never). */
  playedAt: number;
};

type Store = { games: Map<string, HotGame>; loading: Map<string, Promise<HotGame | null>> };
const g = globalThis as unknown as { __smcSwissHot?: Store };
const store = (g.__smcSwissHot ??= { games: new Map(), loading: new Map() });

/** Postgres timestamps without a zone (UTC), as they come out of to_jsonb. */
export const utcDate = (s: string | null): Date | null => (s === null ? null : new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`));

const splitMoves = (m: string) => (m ? m.split(" ") : []);

export const clockOf = (r: GameRowDb) => ({
  moves: splitMoves(r.moves),
  whiteMs: r.whiteMs,
  blackMs: r.blackMs,
  turnStartedAt: r.turnStartedAt.getTime(),
});

const REMOVED = (id: string): GamePlayer => ({ id, userId: null, name: "Removed player", role: "STUDENT", rating: 1500 });

/** The game, its players and tournament in one query. */
async function fetchGame(id: string): Promise<HotGame | null> {
  const rows = await prisma.$queryRaw<
    { g: Record<string, unknown>; t: Record<string, unknown>; w: GamePlayer | null; b: GamePlayer | null }[]
  >`SELECT to_jsonb(g) AS g, to_jsonb(t) AS t, to_jsonb(w) AS w, to_jsonb(b) AS b
    FROM swiss_games g
    JOIN swiss_tournaments t ON t.id = g."tournamentId"
    LEFT JOIN swiss_players w ON w.id = g."whiteId"
    LEFT JOIN swiss_players b ON b.id = g."blackId"
    WHERE g.id = ${id}`;
  const x = rows[0];
  if (!x) return null;
  const raw = x.g as unknown as GameRowDb & { turnStartedAt: string; createdAt: string; finishedAt: string | null };
  if (!raw.blackId) return null;
  const row = { ...raw, turnStartedAt: utcDate(raw.turnStartedAt)!, createdAt: utcDate(raw.createdAt)!, finishedAt: utcDate(raw.finishedAt) } as GameRowDb;
  const t = x.t as unknown as GameMeta["tournament"] & { startsAt: string };
  // A player whose account was deleted since still has games: show them without a name.
  const person = (p: GamePlayer | null, pid: string): GamePlayer => (p ? { id: p.id, userId: p.userId, name: p.name, role: p.role, rating: p.rating } : REMOVED(pid));
  const now = Date.now();
  return {
    row,
    meta: {
      white: person(x.w, row.whiteId),
      black: person(x.b, raw.blackId),
      tournament: { id: t.id, name: t.name, kind: t.kind, timeControl: t.timeControl, incrementSec: t.incrementSec, limitSec: t.limitSec, rounds: t.rounds, startsAt: utcDate(t.startsAt)! },
    },
    epoch: 0,
    chain: Promise.resolve(),
    position: null,
    usedAt: now,
    checkedAt: now,
    playedAt: 0,
  };
}

const MAX_KEPT = 400;
/** Forget games nobody has looked at for a while (never one with writes on the way). */
function tidy() {
  if (store.games.size <= MAX_KEPT) return;
  const cutoff = Date.now() - 10 * 60_000;
  for (const [id, h] of store.games) if (h.usedAt < cutoff) store.games.delete(id);
}

export const peekGame = (id: string) => store.games.get(id) ?? null;

export async function getGame(id: string): Promise<HotGame | null> {
  const h = store.games.get(id);
  if (h) {
    h.usedAt = Date.now();
    return h;
  }
  let p = store.loading.get(id);
  if (!p) {
    p = fetchGame(id)
      .then((x) => {
        if (x) {
          store.games.set(id, x);
          tidy();
        }
        return x;
      })
      .finally(() => store.loading.delete(id));
    store.loading.set(id, p);
  }
  return p;
}

/** The position and the moves in SAN, kept up move by move. */
export function positionOf(h: HotGame) {
  if (!h.position || h.position.moves !== h.row.moves) {
    const moves = splitMoves(h.row.moves);
    h.position = { chess: replay(moves), san: sanList(moves), moves: h.row.moves };
  }
  return h.position;
}

/** Everything a screen needs to show the game (the same for everyone). */
export function publicState(h: HotGame, now = Date.now()) {
  const r = h.row;
  const t = h.meta.tournament;
  const clock = clockOf(r);
  const c = r.status === "PLAYING" ? clocksAt(clock, now) : { whiteMs: r.whiteMs, blackMs: r.blackMs, running: null as Side | null };
  const deadline = r.status === "PLAYING" ? firstMoveDeadline(clock) : null;
  const { san } = positionOf(h);
  const person = (p: GamePlayer, rating: number | null, diff: number | null) => ({ id: p.id, name: p.name, role: p.role, rating: rating ?? p.rating, diff });
  return {
    serverNow: now,
    id: r.id,
    version: r.version,
    tournament: { id: t.id, name: t.name, kind: t.kind, timeControl: t.timeControl, round: r.round, rounds: t.rounds },
    white: person(h.meta.white, r.whiteRating, r.whiteDiff),
    black: person(h.meta.black, r.blackRating, r.blackDiff),
    moves: clock.moves,
    san,
    fen: r.fen,
    status: r.status,
    result: r.result,
    endReason: r.endReason,
    drawOffer: r.drawOffer,
    whiteMs: c.whiteMs,
    blackMs: c.blackMs,
    incrementMs: t.incrementSec * 1000,
    running: c.running,
    firstMoveMs: deadline ? Math.max(0, deadline - now) : null,
    firstMoveTotalMs: FIRST_MOVE_MS,
    pgn:
      r.status === "FINISHED"
        ? pgnFromSan(san, {
            Event: t.name,
            Site: "Strategic Mind Chess",
            Date: t.startsAt.toISOString().slice(0, 10).replace(/-/g, "."),
            Round: String(r.round),
            White: h.meta.white.name,
            Black: h.meta.black.name,
            Result: r.result === "1/2-1/2" ? "1/2-1/2" : (r.result ?? "*"),
            TimeControl: `${t.limitSec}+${t.incrementSec}`,
          })
        : null,
  };
}

export const sideOf = (h: HotGame, userId: string): Side | null => (h.meta.white.userId === userId ? "white" : h.meta.black.userId === userId ? "black" : null);

function push(h: HotGame, force = false) {
  notify("game", h.row.id, h.row.version, JSON.stringify({ v: h.row.version, g: publicState(h), ...(force ? { force: true } : {}) }), force);
}

/** Take over the database's state if it is newer than ours. Returns true if it was. */
export function adopt(h: HotGame, db: GameRowDb, force = false): boolean {
  if (!force && db.version <= h.row.version) return false;
  h.row = db;
  h.epoch++;
  push(h, force);
  return true;
}

/** Ask the database whether another server changed this game. */
export async function recheckGame(id: string): Promise<boolean> {
  const h = store.games.get(id);
  if (!h) {
    const x = await getGame(id);
    if (x) push(x);
    return !!x;
  }
  h.checkedAt = Date.now();
  const db = await prisma.swissGame.findUnique({ where: { id } });
  return !!db && adopt(h, db);
}

/** For screens that ask again now and then: check behind the scenes, at most every 3 seconds. */
export function recheckLater(h: HotGame) {
  if (Date.now() - h.checkedAt < 3000) return;
  void recheckGame(h.row.id).catch(() => undefined);
}

onRemoteGameChange((id) => void recheckGame(id).catch(() => undefined));

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function recover(h: HotGame) {
  for (let i = 0; i < 100; i++) {
    try {
      const db = await prisma.swissGame.findUnique({ where: { id: h.row.id } });
      if (db) adopt(h, db, true);
      return;
    } catch {
      await sleep(2000);
    }
  }
}

/** The columns a change may touch (the names go into the statement as they are). */
const COLUMNS = new Set<string>([
  "result", "status", "endReason", "moves", "fen", "whiteMs", "blackMs", "whiteRating", "blackRating",
  "whiteDiff", "blackDiff", "turnStartedAt", "drawOffer", "manual", "createdAt", "finishedAt",
] satisfies (keyof GamePatch)[]);

/**
 * One statement, so one trip to the database. (Prisma's own update would take
 * three: begin, update, commit, which triples the wait when it is far away.)
 */
function saveRow(id: string, from: number, to: number, patch: GamePatch): Promise<number> {
  const set = Object.entries(patch)
    .filter(([k, v]) => COLUMNS.has(k) && v !== undefined)
    .map(([k, v]) => Prisma.sql`${Prisma.raw(`"${k}"`)} = ${v instanceof Date ? Prisma.sql`${v.toISOString().slice(0, -1)}::timestamp` : v}`);
  return prisma.$executeRaw`UPDATE swiss_games SET ${Prisma.join([...set, Prisma.sql`version = ${to}`])} WHERE id = ${id} AND version = ${from}`;
}

/** Write one change behind the earlier ones. False = refused (the real state was taken over). */
function persist(h: HotGame, from: number, patch: GamePatch, next: GameRowDb): Promise<boolean> {
  const epoch = h.epoch;
  const id = next.id;
  const job = h.chain.then(async () => {
    if (epoch !== h.epoch) return false;
    for (let i = 0; i < 6; i++) {
      try {
        if (await saveRow(id, from, next.version, patch)) return true;
        const db = await prisma.swissGame.findUnique({ where: { id } });
        // An earlier try did get through, only its answer was lost.
        if (db && db.version === next.version && db.moves === next.moves && db.status === next.status && db.result === next.result) return true;
        if (db && epoch === h.epoch) adopt(h, db, true);
        return false;
      } catch (e) {
        console.error("[swiss] saving a game, try", i + 1, e instanceof Error ? e.message : e);
        await sleep(150 * 2 ** i);
      }
    }
    // The database can't be reached: go back to what it last had, as soon as it answers.
    if (epoch === h.epoch) {
      h.epoch++;
      void recover(h);
    }
    throw new Error("Could not save the game.");
  });
  h.chain = job.catch(() => undefined);
  return job;
}

export type Step<T> =
  /** Change the game. */
  | { patch: GamePatch; value: T }
  /** Leave it as it is; `recheck` = first make sure another server doesn't know better. */
  | { patch?: undefined; value: T; recheck?: boolean };

/**
 * Change a game: `step` looks at the newest state and says what to change.
 * The screens see it at once; the answer waits until the database has it.
 */
export async function changeGame<T>(id: string, step: (h: HotGame) => Step<T>): Promise<{ value: T; game: HotGame; changed: boolean } | null> {
  let rechecked = false;
  for (let attempt = 0; attempt < 5; attempt++) {
    const h = await getGame(id);
    if (!h) return null;
    const out = step(h);
    if (!out.patch) {
      if (out.recheck && !rechecked) {
        rechecked = true;
        if (await recheckGame(id)) continue;
      }
      return { value: out.value, game: h, changed: false };
    }
    const from = h.row.version;
    const next: GameRowDb = { ...h.row, ...out.patch, version: from + 1 };
    h.row = next;
    h.playedAt = Date.now();
    push(h);
    if (await persist(h, from, out.patch, next)) return { value: out.value, game: h, changed: true };
  }
  throw new Error("The game changed too often. Try again.");
}

/** Add the rating changes to a finished game on screen (the database already has them). */
export function showRatings(id: string, whiteDiff: number, blackDiff: number) {
  const h = store.games.get(id);
  if (!h) return;
  h.row = { ...h.row, whiteDiff, blackDiff };
  push(h);
}

/** Look at every game of a tournament again (after a change made straight in the database). */
export async function recheckTournamentGames(tournamentId: string) {
  await Promise.all([...store.games.values()].filter((h) => h.row.tournamentId === tournamentId && h.row.status === "PLAYING").map((h) => recheckGame(h.row.id)));
}
