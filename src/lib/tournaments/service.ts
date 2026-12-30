import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import {
  adopt,
  changeGame,
  clockOf,
  getGame,
  peekGame,
  positionOf,
  publicState,
  recheckLater,
  recheckTournamentGames,
  showRatings,
  sideOf,
  utcDate,
  type GamePatch,
  type HotGame,
  type Step,
} from "@/lib/tournaments/hot";
import { formatInTimeZone } from "date-fns-tz";
import { MAX_POINTS, notifyChocolateWon, recalcEligibility } from "@/lib/chocolate";
import { createNotification } from "@/lib/notifications";
import { bumpTournament, knownVersion } from "@/lib/tournaments/live";
import { leaderboardPoints, pairingInput, pairRound, standings, type GameRow, type Standing } from "@/lib/tournaments/swiss";
import {
  applyMove,
  checkFlag,
  clocksAt,
  other,
  parseTimeControl,
  replay,
  sideToMove,
  START_FEN,
  type GameEnd,
  type Side,
} from "@/lib/tournaments/game-logic";

/**
 * SMC Swiss tournaments: open to every signed-in user, played on the SMC
 * board. A background tick (src/instrumentation.ts, plus page polling) makes
 * the scheduled tournaments, starts them on time, ends games on time and
 * pairs each next round. Tournament-wide changes take a Postgres advisory
 * lock, and game moves use the game's version number, so two servers or two
 * clicks can never pair a round twice or lose a move.
 */

export class TournamentError extends Error {}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const IST_OFFSET_MIN = 330;
/** Pause between rounds (after the last game of a round ends). */
export const ROUND_BREAK_MS = 15_000;

export type Kind = "RAPID" | "BLITZ";
export type Slot = { key: string; kind: Kind; weekday: number; time: string; timeControl: string; rounds: number; enabled: boolean };

export const DEFAULT_SLOTS: Slot[] = [
  { key: "tue-rapid", kind: "RAPID", weekday: 2, time: "21:00", timeControl: "8+0", rounds: 5, enabled: true },
  { key: "wed-blitz", kind: "BLITZ", weekday: 3, time: "21:00", timeControl: "3+1", rounds: 7, enabled: true },
];

export const WEEKDAYS = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

// ─── Settings and the weekly schedule ─────────────────────────────────────────

export async function getSettings() {
  const row = await prisma.swissSettings.upsert({
    where: { id: 1 },
    create: { id: 1, slots: DEFAULT_SLOTS as unknown as Prisma.InputJsonValue },
    update: {},
  });
  return { ...row, slots: parseSlots(row.slots) };
}

export function parseSlots(raw: unknown): Slot[] {
  if (!Array.isArray(raw)) return DEFAULT_SLOTS;
  const out: Slot[] = [];
  for (const s of raw as Record<string, unknown>[]) {
    const kind = s.kind === "BLITZ" ? "BLITZ" : "RAPID";
    const weekday = Number(s.weekday);
    const time = String(s.time ?? "");
    const timeControl = String(s.timeControl ?? "");
    const rounds = Number(s.rounds);
    if (!/^[a-z0-9-]{1,40}$/.test(String(s.key ?? ""))) continue;
    if (!(weekday >= 1 && weekday <= 7) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time) || !parseTimeControl(timeControl)) continue;
    if (!(rounds >= 1 && rounds <= 15)) continue;
    out.push({ key: String(s.key), kind, weekday, time, timeControl, rounds, enabled: s.enabled !== false });
  }
  return out;
}

/** The UTC instant of an India-time wall clock time. */
export function istToUtc(y: number, m: number, d: number, time: string) {
  const [hh, mm] = time.split(":").map(Number);
  return new Date(Date.UTC(y, m, d, hh, mm) - IST_OFFSET_MIN * 60_000);
}

/** India-time calendar date parts of an instant (weekday 1 = Monday … 7 = Sunday). */
export function istParts(at: Date) {
  const t = new Date(at.getTime() + IST_OFFSET_MIN * 60_000);
  const wd = t.getUTCDay();
  return { y: t.getUTCFullYear(), m: t.getUTCMonth(), d: t.getUTCDate(), weekday: wd === 0 ? 7 : wd };
}

const pad = (n: number) => String(n).padStart(2, "0");
const kindLabel = (k: string) => (k === "BLITZ" ? "Blitz" : "Rapid");

export function slotName(kind: string, timeControl: string, startsAt: Date) {
  const { weekday } = istParts(startsAt);
  return `SMC ${WEEKDAYS[weekday]} ${kindLabel(kind)} ${timeControl}`;
}

/** Make the scheduled tournaments for the next `daysAhead` days (once each). */
export async function ensureScheduled(now = new Date()) {
  const settings = await getSettings();
  if (!settings.enabled) return;
  // Which of the coming slots already exist (so we only create the missing ones).
  const have = new Set(
    (
      await prisma.swissTournament.findMany({
        where: { slotKey: { not: null }, startsAt: { gte: new Date(now.getTime() - 86_400_000) } },
        select: { slotKey: true },
      })
    ).map((t) => t.slotKey),
  );
  for (let i = 0; i <= settings.daysAhead; i++) {
    const day = istParts(new Date(now.getTime() + i * 86_400_000));
    for (const slot of settings.slots) {
      if (!slot.enabled || slot.weekday !== day.weekday) continue;
      const startsAt = istToUtc(day.y, day.m, day.d, slot.time);
      if (startsAt.getTime() <= now.getTime()) continue;
      const tc = parseTimeControl(slot.timeControl)!;
      const slotKey = `${day.y}-${pad(day.m + 1)}-${pad(day.d)}:${slot.key}`;
      if (have.has(slotKey)) continue;
      await prisma.swissTournament
        .create({
          data: {
            name: slotName(slot.kind, slot.timeControl, startsAt),
            kind: slot.kind,
            timeControl: slot.timeControl,
            limitSec: tc.limitSec,
            incrementSec: tc.incrementSec,
            rounds: slot.rounds,
            startsAt,
            maxPoints: slot.kind === "BLITZ" ? settings.blitzPoints : settings.rapidPoints,
            slotKey,
          },
        })
        .catch((e) => {
          // Already made (unique slotKey): nothing to do.
          if (!(e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")) throw e;
        });
    }
  }
}

/**
 * After the admin changes the schedule: bring the upcoming scheduled
 * tournaments in line. Ones nobody joined yet are removed and made again;
 * ones with players keep their day and get the new time and settings, or are
 * cancelled if their slot is gone.
 */
export async function resyncSchedule() {
  const settings = await getSettings();
  const upcoming = await prisma.swissTournament.findMany({
    where: { status: "SCHEDULED", slotKey: { not: null } },
    include: { _count: { select: { players: true } } },
  });
  for (const t of upcoming) {
    const key = t.slotKey!.split(":")[1];
    const slot = settings.slots.find((s) => s.key === key);
    const day = istParts(t.startsAt);
    const keep = settings.enabled && slot && slot.enabled && slot.weekday === day.weekday;
    if (t._count.players === 0) {
      await prisma.swissTournament.delete({ where: { id: t.id } });
      continue;
    }
    if (!keep) {
      await prisma.swissTournament.update({ where: { id: t.id }, data: { status: "CANCELLED", note: "Removed from the weekly schedule." } });
      continue;
    }
    const tc = parseTimeControl(slot.timeControl)!;
    const startsAt = istToUtc(day.y, day.m, day.d, slot.time);
    await prisma.swissTournament.update({
      where: { id: t.id },
      data: {
        kind: slot.kind,
        name: slotName(slot.kind, slot.timeControl, startsAt),
        timeControl: slot.timeControl,
        limitSec: tc.limitSec,
        incrementSec: tc.incrementSec,
        rounds: slot.rounds,
        startsAt,
        maxPoints: slot.kind === "BLITZ" ? settings.blitzPoints : settings.rapidPoints,
      },
    });
  }
  await ensureScheduled();
  wakeSoon();
}

// ─── Players ─────────────────────────────────────────────────────────────────

type Viewer = { id: string; name: string; role: string };

/** The columns of swiss_ratings for a kind of tournament: Rapid and Blitz have separate ratings. */
const ratingColumns = (kind: string) =>
  kind === "BLITZ" ? { rating: Prisma.raw('"blitzRating"'), games: Prisma.raw('"blitzGames"') } : { rating: Prisma.raw('"rating"'), games: Prisma.raw('"games"') };

/**
 * The player's own SMC tournament ratings (no other chess account is
 * involved), and their student profile if they have one.
 */
async function ratingFor(userId: string) {
  const [r, sp] = await Promise.all([
    prisma.swissRating.findUnique({ where: { userId }, select: { rapidRating: true, blitzRating: true, username: true, bannedAt: true } }),
    prisma.studentProfile.findUnique({ where: { userId }, select: { id: true } }),
  ]);
  return { rapid: r?.rapidRating ?? 1500, blitz: r?.blitzRating ?? 1500, username: r?.username ?? null, studentProfileId: sp?.id ?? null, banned: !!r?.bannedAt };
}

// ─── Tournament usernames ────────────────────────────────────────────────────

export const USERNAME_RULE = "3–20 letters, numbers, _ or -";
const USERNAME_RE = /^[A-Za-z0-9_-]{3,20}$/;

/** Thrown by join() when the player hasn't picked their tournament username yet. */
export class UsernameRequired extends TournamentError {
  constructor() {
    super("Choose your tournament username first.");
  }
}

/** The player's SMC tournament username (null until they choose one). */
export async function getTournamentUsername(userId: string) {
  return (await prisma.swissRating.findUnique({ where: { userId }, select: { username: true } }))?.username ?? null;
}

/**
 * Sets the player's tournament username. It is chosen once and then fixed;
 * no two players can have the same one (capital letters don't count).
 */
export async function setTournamentUsername(userId: string, raw: string) {
  const username = String(raw ?? "").trim();
  if (!USERNAME_RE.test(username)) throw new TournamentError(`A username needs ${USERNAME_RULE}.`);
  const mine = await prisma.swissRating.findUnique({ where: { userId }, select: { username: true } });
  if (mine?.username) throw new TournamentError(`Your tournament username is already ${mine.username} — it can't be changed.`);
  const taken = await prisma.swissRating.findFirst({ where: { username: { equals: username, mode: "insensitive" } }, select: { userId: true } });
  if (taken) throw new TournamentError("That username is taken — try another.");
  try {
    await prisma.swissRating.upsert({ where: { userId }, create: { userId, username }, update: { username } });
    whoCache.delete(userId);
  } catch {
    throw new TournamentError("That username is taken — try another.");
  }
  return username;
}

/** Elo update after a finished game (K = 40 for the first 30 games, then 20). */
export function eloChange(a: number, b: number, scoreA: number, gamesA: number) {
  const expected = 1 / (1 + 10 ** ((b - a) / 400));
  const k = gamesA < 30 ? 40 : 20;
  return Math.round(k * (scoreA - expected));
}

/**
 * Both players' new ratings after a game that really took place. One database
 * statement does all of it (ratings, the game's changes, the tournament's
 * "rating after"), and only once per game, so it is safe to try again.
 */
async function rateGame(h: HotGame) {
  const { row, meta } = h;
  const uw = meta.white.userId;
  const ub = meta.black.userId;
  if (!uw || !ub || uw === ub || !row.result) return;
  const score = row.result === "1-0" ? 1 : row.result === "0-1" ? 0 : 0.5;
  const blitz = meta.tournament.kind === "BLITZ";
  const col = ratingColumns(meta.tournament.kind);
  for (let i = 0; ; i++) {
    try {
      const rows = await prisma.swissRating.findMany({ where: { userId: { in: [uw, ub] } }, select: { userId: true, rapidRating: true, rapidGames: true, blitzRating: true, blitzGames: true } });
      const of = (id: string) => {
        const r = rows.find((x) => x.userId === id);
        return r ? { rating: blitz ? r.blitzRating : r.rapidRating, games: blitz ? r.blitzGames : r.rapidGames } : { rating: 1500, games: 0 };
      };
      const w = of(uw);
      const b = of(ub);
      const floor = (r: number, d: number) => Math.max(100, r + d) - r; // never below 100
      const dw = floor(w.rating, eloChange(w.rating, b.rating, score, w.games));
      const db = floor(b.rating, eloChange(b.rating, w.rating, 1 - score, b.games));
      await prisma.$executeRaw`
        WITH done AS (
          UPDATE swiss_games SET "whiteDiff" = ${dw}::int, "blackDiff" = ${db}::int WHERE id = ${row.id} AND "whiteDiff" IS NULL RETURNING id
        ), rw AS (
          UPDATE swiss_ratings SET ${col.rating} = GREATEST(100, ${col.rating} + ${dw}::int), ${col.games} = ${col.games} + 1, "updatedAt" = (now() AT TIME ZONE 'UTC')
          WHERE "userId" = ${uw} AND EXISTS (SELECT 1 FROM done) RETURNING ${col.rating} AS rating
        ), rb AS (
          UPDATE swiss_ratings SET ${col.rating} = GREATEST(100, ${col.rating} + ${db}::int), ${col.games} = ${col.games} + 1, "updatedAt" = (now() AT TIME ZONE 'UTC')
          WHERE "userId" = ${ub} AND EXISTS (SELECT 1 FROM done) RETURNING ${col.rating} AS rating
        ), pw AS (
          UPDATE swiss_players SET "ratingAfter" = (SELECT rating FROM rw) WHERE id = ${row.whiteId} AND EXISTS (SELECT 1 FROM rw)
        )
        UPDATE swiss_players SET "ratingAfter" = (SELECT rating FROM rb) WHERE id = ${row.blackId} AND EXISTS (SELECT 1 FROM rb)`;
      showRatings(row.id, dw, db);
      return;
    } catch (e) {
      if (i >= 3) throw e;
      await sleep(500 * 2 ** i);
    }
  }
}

/** Late joining is allowed until more than half of the rounds have started. */
export const canLateJoin = (currentRound: number, rounds: number) => currentRound <= Math.floor(rounds / 2);

/** A player who left (or missed a game) may come back while there is another round to be paired in. */
export const canRejoin = (currentRound: number, rounds: number) => currentRound < rounds;

export const BANNED_MESSAGE = "You are banned from SMC tournaments for breaking the fair play rules. Please talk to the academy.";

export async function join(tournamentId: string, viewer: Viewer, opts: { classMember?: boolean } = {}) {
  // Read before taking the lock: inside the transaction only `tx` may be used.
  const [{ rapid, blitz, username, studentProfileId, banned }, open, before] = await Promise.all([
    ratingFor(viewer.id),
    prisma.swissTournament.findUnique({ where: { id: tournamentId } }),
    prisma.swissPlayer.findUnique({ where: { tournamentId_userId: { tournamentId, userId: viewer.id } } }),
  ]);
  if (banned && !opts.classMember) throw new TournamentError(BANNED_MESSAGE);
  if (!username) throw new UsernameRequired();
  const check = (t: { status: string; classSessionId: string | null } | null) => {
    if (!t) throw new TournamentError("Tournament not found.");
    if (t.classSessionId && !opts.classMember) throw new TournamentError("This tournament is for one class only.");
    if (t.status === "FINISHED" || t.status === "CANCELLED") throw new TournamentError("This tournament is over.");
  };
  check(open);
  if (before?.disqualified) throw new TournamentError("You can't rejoin this tournament.");
  if (before && open!.status === "RUNNING") {
    // Coming back: paired from the next round on, whichever round it is.
    if (before.withdrawn) {
      if (!canRejoin(open!.currentRound, open!.rounds)) throw new TournamentError("The last round has already started, so there are no more games to join.");
      await prisma.swissPlayer.updateMany({ where: { id: before.id, disqualified: false }, data: { withdrawn: false } });
      await bumpTournament(tournamentId);
      wakeSoon();
    }
    return;
  }
  await withTournamentLock(tournamentId, async (tx) => {
    const t = await tx.swissTournament.findUnique({ where: { id: tournamentId } });
    check(t);
    const existing = await tx.swissPlayer.findUnique({ where: { tournamentId_userId: { tournamentId, userId: viewer.id } } });
    if (existing?.disqualified) throw new TournamentError("You can't rejoin this tournament.");
    if (existing) {
      if (existing.withdrawn || existing.name !== username) await tx.swissPlayer.update({ where: { id: existing.id }, data: { withdrawn: false, name: username } });
      return;
    }
    if (t!.status === "RUNNING" && !canLateJoin(t!.currentRound, t!.rounds)) throw new TournamentError("Joining has closed: more than half the rounds have started.");
    const count = await tx.swissPlayer.count({ where: { tournamentId } });
    const p = await tx.swissPlayer.create({
      data: {
        tournamentId,
        userId: viewer.id,
        name: username,
        role: viewer.role,
        studentProfileId,
        rating: t!.kind === "BLITZ" ? blitz : rapid,
        joinedRound: t!.currentRound,
        seed: t!.status === "RUNNING" ? count + 1 : 0,
      },
    });
    // Joining during a round: half a point for that round (once).
    if (t!.status === "RUNNING" && t!.currentRound >= 1) {
      await tx.swissGame.create({
        data: { tournamentId, round: t!.currentRound, board: 999, whiteId: p.id, status: "BYE", result: "half", endReason: "half", finishedAt: new Date() },
      });
    }
  });
  await bumpTournament(tournamentId);
  wakeSoon();
}

/** Leave a tournament. A game being played is given up, so the opponent isn't left waiting. */
export async function withdraw(tournamentId: string, userId: string) {
  const [p, t] = await Promise.all([
    prisma.swissPlayer.findUnique({ where: { tournamentId_userId: { tournamentId, userId } } }),
    prisma.swissTournament.findUnique({ where: { id: tournamentId }, select: { status: true } }),
  ]);
  if (!p || !t) return;
  if (t.status === "SCHEDULED") await prisma.swissPlayer.deleteMany({ where: { id: p.id } });
  else {
    await prisma.swissPlayer.updateMany({ where: { id: p.id }, data: { withdrawn: true } });
    await giveUpGame(tournamentId, p.id);
  }
  await bumpTournament(tournamentId);
  wakeSoon();
}

/** The player's game in this tournament, if one is being played, is lost. */
async function giveUpGame(tournamentId: string, playerId: string, reason?: "admin") {
  const g = await prisma.swissGame.findFirst({ where: { tournamentId, status: "PLAYING", OR: [{ whiteId: playerId }, { blackId: playerId }] }, select: { id: true } });
  if (!g) return;
  await endGame(
    g.id,
    (h) => ({
      result: lossFor(h.row.whiteId === playerId ? "white" : "black"),
      // Before both first moves there was no real game: it isn't rated.
      reason: reason ?? (clockOf(h.row).moves.length < 2 ? "noshow" : "resign"),
    }),
    Date.now(),
    { manual: !!reason },
  );
}

// ─── Locking ─────────────────────────────────────────────────────────────────

type Tx = Prisma.TransactionClient;

/** Runs `fn` while holding the tournament's lock; waits for another holder. */
async function withTournamentLock<T>(id: string, fn: (tx: Tx) => Promise<T>) {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"swiss:" + id}))`;
      return fn(tx);
    },
    { timeout: 30_000, maxWait: 15_000 },
  );
}

/** Like withTournamentLock, but gives up (returns null) if someone else holds it. */
async function tryTournamentLock<T>(id: string, fn: (tx: Tx) => Promise<T>) {
  return prisma.$transaction(
    async (tx) => {
      const [{ ok }] = await tx.$queryRaw<{ ok: boolean }[]>`SELECT pg_try_advisory_xact_lock(hashtext(${"swiss:" + id})) AS ok`;
      if (!ok) return null;
      return fn(tx);
    },
    { timeout: 30_000, maxWait: 15_000 },
  );
}

// ─── Running a tournament ───────────────────────────────────────────────────

/** Number of rounds actually played: tiny fields can't play many Swiss rounds. */
export function effectiveRounds(configured: number, players: number) {
  if (players <= 4) return Math.max(1, Math.min(configured, players - 1));
  return Math.min(configured, Math.ceil(players / 2) + 1);
}

async function startTournament(tx: Tx, t: { id: string; kind: string; rounds: number; limitSec: number }, now: Date) {
  // (Ratings as they are now, not as they were when each player pressed Join.)
  const joined = await tx.$queryRaw<{ id: string; createdAt: Date; rating: number }[]>`
    SELECT p.id, p."createdAt", COALESCE(r.${ratingColumns(t.kind).rating}, 1500)::int AS rating
    FROM swiss_players p LEFT JOIN swiss_ratings r ON r."userId" = p."userId"
    WHERE p."tournamentId" = ${t.id} AND NOT p.withdrawn AND NOT p.disqualified`;
  if (joined.length < 2) {
    await tx.swissTournament.update({ where: { id: t.id }, data: { status: "CANCELLED", note: "Not enough players joined (at least 2 are needed).", finishedAt: now } });
    return;
  }
  const players = joined.sort((a, b) => b.rating - a.rating || a.createdAt.getTime() - b.createdAt.getTime());
  await tx.$executeRaw`
    UPDATE swiss_players p SET seed = v.seed, rating = v.rating
    FROM (SELECT unnest(${players.map((p) => p.id)}::text[]) AS id, unnest(${players.map((_, i) => i + 1)}::int[]) AS seed, unnest(${players.map((p) => p.rating)}::int[]) AS rating) v
    WHERE p.id = v.id`;
  const rounds = effectiveRounds(t.rounds, players.length);
  await tx.swissTournament.update({ where: { id: t.id }, data: { status: "RUNNING", rounds, currentRound: 0 } });
  await pairNextRound(tx, { id: t.id, kind: t.kind, currentRound: 0, limitSec: t.limitSec });
}

async function pairNextRound(tx: Tx, t: { id: string; kind: string; currentRound: number; limitSec: number }) {
  const tournamentId = t.id;
  const round = t.currentRound + 1;
  const all = await tx.$queryRaw<{ id: string; seed: number; withdrawn: boolean; disqualified: boolean; rating: number }[]>`
    SELECT p.id, p.seed, p.withdrawn, p.disqualified, COALESCE(r.${ratingColumns(t.kind).rating}, p.rating)::int AS rating
    FROM swiss_players p LEFT JOIN swiss_ratings r ON r."userId" = p."userId"
    WHERE p."tournamentId" = ${tournamentId}`;
  const games = await tx.swissGame.findMany({ where: { tournamentId }, select: { round: true, whiteId: true, blackId: true, result: true } });
  const active = all.filter((p) => !p.withdrawn && !p.disqualified);
  // Someone who already has a result this round (late-join half point) sits it out.
  const hasRow = new Set(games.filter((g) => g.round === round).flatMap((g) => [g.whiteId, g.blackId]));
  const toPair = new Set(active.filter((p) => !hasRow.has(p.id)).map((p) => p.id));
  const input = pairingInput(all.map((p) => ({ id: p.id, seed: p.seed || 9999 })), games).filter((x) => toPair.has(x.id));
  const pairs = pairRound(input);
  const ratingOf = new Map(all.map((p) => [p.id, p.rating]));
  const ms = t.limitSec * 1000;
  // The first-move minute starts when the boards are ready, not when we began to work them out.
  const at = new Date();
  await tx.swissGame.createMany({
    data: pairs.map((p, i) =>
      p.black
        ? {
            tournamentId,
            round,
            board: i + 1,
            whiteId: p.white,
            blackId: p.black,
            status: "PLAYING",
            whiteMs: ms,
            blackMs: ms,
            whiteRating: ratingOf.get(p.white),
            blackRating: ratingOf.get(p.black),
            turnStartedAt: at,
            fen: START_FEN,
          }
        : { tournamentId, round, board: i + 1, whiteId: p.white, status: "BYE", result: "bye", endReason: "bye", finishedAt: at },
    ),
  });
  await tx.swissTournament.update({ where: { id: tournamentId }, data: { currentRound: round, roundStartedAt: at } });
}

async function finishTournament(tx: Tx, tournamentId: string, now: Date) {
  await tx.swissTournament.update({ where: { id: tournamentId }, data: { status: "FINISHED", finishedAt: now } });
}

/** One step for a running tournament: next round, or the end. */
async function advance(tournamentId: string, now: Date) {
  return tryTournamentLock(tournamentId, async (tx) => {
    const t = await tx.swissTournament.findUnique({ where: { id: tournamentId } });
    if (!t) return false;
    if (t.status === "SCHEDULED") {
      if (t.startsAt.getTime() > now.getTime()) return false;
      await startTournament(tx, t, now);
      return true;
    }
    if (t.status !== "RUNNING") return false;
    const current = await tx.swissGame.findMany({ where: { tournamentId, round: t.currentRound } });
    if (current.some((g) => g.status === "PLAYING")) return false;
    const lastEnd = Math.max(t.roundStartedAt?.getTime() ?? 0, ...current.map((g) => g.finishedAt?.getTime() ?? 0));
    const active = await tx.swissPlayer.count({ where: { tournamentId, withdrawn: false, disqualified: false } });
    if (t.currentRound >= t.rounds || active < 2) {
      await finishTournament(tx, tournamentId, now);
      return "finished" as const;
    }
    if (now.getTime() - lastEnd < ROUND_BREAK_MS) return false;
    await pairNextRound(tx, t);
    return true;
  });
}

// ─── Games ───────────────────────────────────────────────────────────────────

/** Several changes at once (games ending together, chat) become one update for the screens. */
const bumpState = globalThis as unknown as { __smcSwissBumps?: Map<string, Promise<unknown>> };
const bumps = (bumpState.__smcSwissBumps ??= new Map());
function bumpSoon(tournamentId: string): Promise<unknown> {
  let p = bumps.get(tournamentId);
  if (!p) {
    p = sleep(120).then(() => {
      bumps.delete(tournamentId);
      return bumpTournament(tournamentId);
    });
    bumps.set(tournamentId, p);
  }
  return p;
}

/** What follows once a game is over: ratings, standings, the next round. */
async function afterEnd(h: HotGame) {
  const { row } = h;
  // Games that really took place count for the SMC rating.
  if (row.endReason !== "noshow" && row.endReason !== "admin") await rateGame(h).catch((e) => console.error("[swiss] rating", e));
  // A player who never made their first move leaves the tournament (they can rejoin).
  if (row.endReason === "noshow") {
    const loser = row.result === "1-0" ? row.blackId : row.whiteId;
    if (loser) await prisma.swissPlayer.updateMany({ where: { id: loser }, data: { withdrawn: true } });
  }
  await bumpSoon(row.tournamentId);
  wakeSoon();
}

const later = (p: Promise<unknown>) => void p.catch((e) => console.error("[swiss] after a game", e));

const endPatch = (h: HotGame, end: GameEnd, now: number, manual = false): GamePatch => {
  const c = clocksAt(clockOf(h.row), now);
  return {
    status: "FINISHED",
    result: end.result,
    endReason: end.reason,
    whiteMs: c.whiteMs,
    blackMs: c.blackMs,
    drawOffer: null,
    finishedAt: new Date(now),
    ...(manual ? { manual: true } : {}),
  };
};

/** Ends a game if it is still being played and `decide` (looking at its newest state) says so. */
async function endGame(gameId: string, decide: (h: HotGame) => GameEnd | null, now: number, opts: { manual?: boolean } = {}) {
  const r = await changeGame<boolean>(gameId, (h) => {
    if (h.row.status !== "PLAYING") return { value: false };
    const end = decide(h);
    return end ? { patch: endPatch(h, end, now, opts.manual), value: true } : { value: false };
  });
  if (r?.changed) await afterEnd(r.game);
  return !!r?.changed;
}

const lossFor = (side: Side): "1-0" | "0-1" => (side === "white" ? "0-1" : "1-0");

type MoveResult = { ok: true } | { ok: false; error: string };

/**
 * A player's move. `ply` is the move's place in the game (0 = white's first),
 * so a move sent twice over a weak connection is played once; `at` is when it
 * reached the server.
 */
export async function playMove(gameId: string, userId: string, uci: string, opts: { ply?: number; at?: number } = {}): Promise<MoveResult> {
  const no = (error: string, recheck = false): Step<MoveResult> => ({ value: { ok: false, error }, recheck });
  let ended = false;
  const r = await changeGame<MoveResult>(gameId, (h) => {
    ended = false;
    const { row } = h;
    const side = sideOf(h, userId);
    if (!side) throw new TournamentError("You are not playing this game.");
    const clock = clockOf(row);
    if (opts.ply !== undefined && sideToMove(opts.ply) === side && clock.moves[opts.ply] === uci) return { value: { ok: true } };
    if (row.status !== "PLAYING") return no("The game is over.");
    if (opts.ply !== undefined && opts.ply !== clock.moves.length) return no("The position changed. Try again.", true);
    if (sideToMove(clock.moves.length) !== side) return no("It's not your turn.", true);
    const now = Math.max(opts.at ?? Date.now(), clock.turnStartedAt);
    const pos = positionOf(h);
    const out = applyMove(clock, uci, now, h.meta.tournament.incrementSec * 1000, pos.chess);
    if (!out.ok) {
      if (!out.flagged) return no(out.error, true);
      ended = true;
      return { patch: endPatch(h, out.flagged, now), value: { ok: false, error: out.error } };
    }
    pos.san.push(out.san);
    pos.moves = out.moves.join(" ");
    ended = !!out.end;
    return {
      value: { ok: true },
      patch: {
        moves: pos.moves,
        fen: out.fen,
        whiteMs: out.whiteMs,
        blackMs: out.blackMs,
        turnStartedAt: new Date(out.turnStartedAt),
        // A move declines the opponent's draw offer; your own offer stays.
        drawOffer: row.drawOffer === side ? side : null,
        ...(out.end ? { status: "FINISHED", result: out.end.result, endReason: out.end.reason, finishedAt: new Date(now), drawOffer: null } : {}),
      },
    };
  });
  if (!r) throw new TournamentError("Game not found.");
  if (r.changed && ended) later(afterEnd(r.game));
  return r.value;
}

export async function gameCommand(gameId: string, userId: string, cmd: "resign" | "draw-offer" | "draw-decline" | "flag") {
  const now = Date.now();
  const r = await changeGame<boolean>(gameId, (h) => {
    const { row } = h;
    if (row.status !== "PLAYING") return { value: false };
    const clock = clockOf(row);
    if (cmd === "flag") {
      // Anyone watching may ask the server to check the clock.
      const end = checkFlag(clock, now);
      return end ? { patch: endPatch(h, end, now), value: true } : { value: false };
    }
    const side = sideOf(h, userId);
    if (!side) throw new TournamentError("You are not playing this game.");
    if (cmd === "resign") return { patch: endPatch(h, { result: lossFor(side), reason: "resign" }, now), value: true };
    if (cmd === "draw-offer") {
      if (row.drawOffer === other(side)) return { patch: endPatch(h, { result: "1/2-1/2", reason: "agreement" }, now), value: true };
      if (clock.moves.length < 2) throw new TournamentError("You can offer a draw after the first moves.");
      return row.drawOffer === side ? { value: false } : { patch: { drawOffer: side }, value: false };
    }
    return row.drawOffer === other(side) ? { patch: { drawOffer: null }, value: false } : { value: false };
  });
  if (!r) throw new TournamentError("Game not found.");
  if (r.changed && r.value) later(afterEnd(r.game));
}

// ─── The background tick ─────────────────────────────────────────────────────

const tickState = globalThis as unknown as { __smcSwissTick?: { running: boolean; startedAt: number; nextWake: number; lastSchedule: number } };
const ts = (tickState.__smcSwissTick ??= { running: false, startedAt: 0, nextWake: 0, lastSchedule: 0 });

/** Ask the tick loop to look again right away (something changed). */
export function wakeSoon() {
  ts.nextWake = 0;
}

/**
 * If the server stopped (or lost the database) just as a game or a tournament
 * ended, the rating or the leaderboard points are still missing: give them now.
 * Both are safe to run again.
 */
async function catchUp(now: Date) {
  const from = new Date(now.getTime() - 2 * 86_400_000);
  const to = new Date(now.getTime() - 60_000);
  const games = await prisma.swissGame.findMany({
    where: { status: "FINISHED", blackId: { not: null }, whiteDiff: null, whiteRating: { not: null }, endReason: { notIn: ["noshow", "admin"] }, finishedAt: { gte: from, lte: to } },
    orderBy: { finishedAt: "asc" },
    select: { id: true, tournamentId: true },
  });
  for (const g of games) {
    const h = await getGame(g.id);
    if (h) await rateGame(h);
  }
  for (const id of new Set(games.map((g) => g.tournamentId))) await bumpTournament(id);
  const unpaid = await prisma.swissTournament.findMany({
    where: { status: "FINISHED", pointsAwarded: false, classSessionId: null, finishedAt: { gte: from, lte: to } },
    select: { id: true },
  });
  for (const t of unpaid) await awardPoints(t.id);
}

/**
 * Starts due tournaments, ends games whose clock ran out, pairs next rounds
 * and finishes tournaments. Cheap when nothing is happening: it then sleeps
 * until the next start (or a minute).
 */
export async function tick(force = false) {
  const nowMs = Date.now();
  // A tick that has hung (e.g. a lost database connection) must not stop the loop for good.
  if (ts.running && nowMs - ts.startedAt > 45_000) {
    console.warn("[swiss] previous tick hung; starting a new one");
    ts.running = false;
  }
  if (ts.running || (!force && nowMs < ts.nextWake)) return;
  ts.running = true;
  ts.startedAt = nowMs;
  try {
    const now = new Date(nowMs);
    if (nowMs - ts.lastSchedule > 10 * 60_000) {
      ts.lastSchedule = nowMs;
      await ensureScheduled(now);
      await catchUp(now).catch((e) => console.error("[swiss] catch up", e));
    }
    const [due, running] = await Promise.all([
      prisma.swissTournament.findMany({ where: { status: "SCHEDULED", startsAt: { lte: now } }, select: { id: true } }),
      prisma.swissTournament.findMany({ where: { status: "RUNNING" }, select: { id: true } }),
    ]);
    const busy = new Set<string>();
    if (running.length) {
      const playing = await prisma.swissGame.findMany({ where: { status: "PLAYING", tournamentId: { in: running.map((r) => r.id) } } });
      const at = Date.now();
      const out: string[] = [];
      for (const db of playing) {
        busy.add(db.tournamentId);
        const h = peekGame(db.id);
        if (h) adopt(h, db);
        const row = h?.row ?? db;
        if (row.status !== "PLAYING") continue; // over; the database hears of it in a moment
        // A game played through another server may have a move on its way to the database: wait a little longer.
        const grace = h && h.playedAt > 0 ? 300 : 3000;
        if (checkFlag(clockOf(row), at - grace)) out.push(db.id);
      }
      await Promise.all(out.map((id) => endGame(id, (h) => checkFlag(clockOf(h.row), at), at).catch((e) => console.error("[swiss] end game", e))));
    }
    // A round with games still on needs nothing.
    for (const t of [...due, ...running.filter((r) => !busy.has(r.id))]) {
      const r = await advance(t.id, now).catch((e) => {
        console.error("[swiss] advance", e);
        return false;
      });
      if (r) await bumpTournament(t.id);
      if (r === "finished") await awardPoints(t.id).catch((e) => console.error("[swiss] points", e));
    }
    if (running.length || due.length) ts.nextWake = Date.now() + 1000;
    else {
      const next = await prisma.swissTournament.findFirst({ where: { status: "SCHEDULED" }, orderBy: { startsAt: "asc" }, select: { startsAt: true } });
      ts.nextWake = Math.min(Date.now() + 60_000, next ? next.startsAt.getTime() : Infinity);
    }
  } finally {
    ts.running = false;
  }
}

// ─── Leaderboard points ──────────────────────────────────────────────────────

function periodStarts(at: Date) {
  const day = at.getUTCDay();
  const mondayOffset = day === 0 ? -6 : 1 - day;
  return {
    WEEKLY: new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate() + mondayOffset)),
    MONTHLY: new Date(Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), 1)),
  };
}

/**
 * Gives enrolled students their leaderboard tournament points for a finished
 * tournament: score ÷ rounds × the tournament's maximum (Rapid 15, Blitz 10),
 * e.g. 4 out of 5 in a Rapid = 12. Safe to run again (after an admin
 * correction): the tournament's rows are replaced.
 */
export async function awardPoints(tournamentId: string) {
  const t = await prisma.swissTournament.findUnique({ where: { id: tournamentId } });
  // Class mini tournaments are practice: no leaderboard points.
  if (!t || t.status !== "FINISHED" || t.classSessionId) return;
  const { rows, games } = await computeStandings(tournamentId);
  const players = await prisma.swissPlayer.findMany({
    where: { tournamentId, studentProfileId: { not: null }, disqualified: false },
    select: { id: true, studentProfileId: true, userId: true, name: true },
  });
  const enrolled = new Set(
    (
      await prisma.batchStudent.findMany({
        where: { studentProfileId: { in: players.map((p) => p.studentProfileId!) } },
        select: { studentProfileId: true },
      })
    ).map((b) => b.studentProfileId),
  );
  const starts = periodStarts(t.startsAt);
  const data: Prisma.TournamentScoreCreateManyInput[] = [];
  for (const p of players) {
    if (!enrolled.has(p.studentProfileId!)) continue;
    const st = rows.find((r) => r.id === p.id);
    if (!st) continue;
    const pts = leaderboardPoints(st.score, t.rounds, t.maxPoints);
    for (const periodType of ["WEEKLY", "MONTHLY"] as const) {
      data.push({
        studentProfileId: p.studentProfileId!,
        swissTournamentId: tournamentId,
        periodType,
        periodStart: starts[periodType],
        tournamentDate: t.startsAt,
        score: pts,
        performance: pts,
        notes: `${t.name}: ${st.score}/${t.rounds}`,
      });
    }
  }
  // Chocolate Points: 1 for finishing 1st, or for being the Best SMC player.
  const month = formatInTimeZone(t.startsAt, "Asia/Kolkata", "yyyy-MM");
  const [active, chocolateBefore] = await Promise.all([
    activeStudents(players.map((p) => p.studentProfileId!)),
    prisma.chocolateTournamentPoint.findMany({ where: { swissTournamentId: tournamentId }, select: { studentProfileId: true } }),
  ]);
  const winners = t.startsAt >= CHOCOLATE_FROM ? chocolateWinners(rows, games, players, active) : [];
  const touched = new Set([
    ...data.map((d) => d.studentProfileId),
    ...(await prisma.tournamentScore.findMany({ where: { swissTournamentId: tournamentId }, select: { studentProfileId: true } })).map((r) => r.studentProfileId),
  ]);
  await prisma.$transaction([
    prisma.tournamentScore.deleteMany({ where: { swissTournamentId: tournamentId } }),
    prisma.tournamentScore.createMany({ data }),
    prisma.chocolateTournamentPoint.deleteMany({ where: { swissTournamentId: tournamentId } }),
    prisma.chocolateTournamentPoint.createMany({ data: winners.map(({ studentProfileId, firstPlace, bestSmc }) => ({ swissTournamentId: tournamentId, studentProfileId, month, firstPlace, bestSmc })) }),
    prisma.swissTournament.update({ where: { id: tournamentId }, data: { pointsAwarded: true } }),
  ]);
  const recount = new Set([...winners.map((w) => w.studentProfileId), ...chocolateBefore.map((c) => c.studentProfileId)]);
  if (recount.size) {
    for (const id of recount) {
      try {
        const total = await recalcEligibility(id, month);
        const w = winners.find((x) => x.studentProfileId === id);
        if (!w) continue;
        await createNotification({
          recipientId: w.userId,
          type: "MANAGEMENT_POINTS_AWARDED",
          title: "🍫 +1 Chocolate Point!",
          message: `${w.firstPlace ? "You finished 1st" : "You are the Best SMC player"} in ${t.name}. Total this month: ${total.totalPoints}/${MAX_POINTS}`,
          eventKey: `CHOCOLATE_TOURNAMENT:${tournamentId}:${id}`,
          href: "/student",
        });
        if (total.isEligible) await notifyChocolateWon({ studentProfileId: id, userId: w.userId, name: w.name }, month, total.totalPoints);
      } catch (e) {
        console.error("[swiss] chocolate point", e);
      }
    }
    // Show the Best SMC player to everyone who has the results open.
    await bumpTournament(tournamentId);
  }
  // Refresh the leaderboard for these students. Not waited for: without the job
  // queue it would never return, and the other tournaments must go on.
  void (async () => {
    const { leaderboardCalcQueue } = await import("@/workers/leaderboard.queues");
    for (const periodType of ["WEEKLY", "MONTHLY"] as const) {
      const periodStart = starts[periodType];
      const periodEnd =
        periodType === "WEEKLY"
          ? new Date(periodStart.getTime() + 7 * 86_400_000 - 1)
          : new Date(Date.UTC(periodStart.getUTCFullYear(), periodStart.getUTCMonth() + 1, 1) - 1);
      for (const studentProfileId of touched) {
        await leaderboardCalcQueue.add(
          "calc-leaderboard",
          { periodType, periodStart: periodStart.toISOString(), periodEnd: periodEnd.toISOString(), studentProfileId },
          { delay: 2000 },
        );
      }
    }
  })().catch((e) => console.warn("[swiss] could not queue a leaderboard refresh:", e));
}

// ─── Best SMC and Chocolate Points ───────────────────────────────────────────

/** Tournaments that start from this day on give Chocolate Points. */
const CHOCOLATE_FROM = new Date("2026-12-30T00:00:00+05:30");
/** Levels that are too strong for the Best SMC category. */
export const ADVANCED_LEVELS = ["ADVANCE_1", "ADVANCE_2", "ELITE"] as const;
const isAdvanced = (level: string | null) => !!level && (ADVANCED_LEVELS as readonly string[]).includes(level);

/** Students in an active batch, and whether they are Advanced (by their own level or a batch's). */
async function activeStudents(studentProfileIds: string[]) {
  const rows = await prisma.batchStudent.findMany({
    where: { studentProfileId: { in: studentProfileIds }, batch: { isActive: true } },
    select: { studentProfileId: true, batch: { select: { level: true } }, student: { select: { level: true } } },
  });
  const out = new Map<string, { advanced: boolean }>();
  for (const r of rows) {
    const s = out.get(r.studentProfileId) ?? { advanced: isAdvanced(r.student.level) };
    if (isAdvanced(r.batch.level)) s.advanced = true;
    out.set(r.studentProfileId, s);
  }
  return out;
}

/**
 * Who wins a Chocolate Point: the student who finished 1st, and the Best SMC
 * player (the highest placed student in an active batch who isn't Advanced).
 * Only students in a batch, who played at least one game; the same student
 * gets one point, not two.
 */
export function chocolateWinners<P extends { id: string; studentProfileId: string | null }>(
  rows: { id: string; rank: number }[],
  games: { whiteId: string; blackId: string | null; status: string; endReason: string | null }[],
  players: P[],
  active: Map<string, { advanced: boolean }>,
) {
  const played = new Set(games.filter((g) => g.blackId && g.status === "FINISHED" && g.endReason !== "noshow").flatMap((g) => [g.whiteId, g.blackId!]));
  const byId = new Map(players.map((p) => [p.id, p]));
  const out: (P & { studentProfileId: string; firstPlace: boolean; bestSmc: boolean })[] = [];
  let best = false;
  for (const r of [...rows].filter((x) => x.rank > 0).sort((a, b) => a.rank - b.rank)) {
    const p = byId.get(r.id);
    const s = p?.studentProfileId ? active.get(p.studentProfileId) : undefined;
    if (!p || !s || !played.has(r.id)) continue;
    const firstPlace = r.rank === 1;
    const bestSmc = !best && !s.advanced;
    if (bestSmc) best = true;
    if (firstPlace || bestSmc) out.push({ ...p, studentProfileId: p.studentProfileId!, firstPlace, bestSmc });
    if (best) break;
  }
  return out;
}

// ─── Views ───────────────────────────────────────────────────────────────────

export async function computeStandings(tournamentId: string) {
  const [players, games] = await Promise.all([
    prisma.swissPlayer.findMany({ where: { tournamentId } }),
    prisma.swissGame.findMany({ where: { tournamentId }, orderBy: [{ round: "asc" }, { board: "asc" }] }),
  ]);
  return { rows: rankPlayers(players, games), players, games };
}

/** The standings, with disqualified players unranked at the bottom. */
function rankPlayers(
  players: { id: string; seed: number; disqualified: boolean }[],
  games: { round: number; whiteId: string; blackId: string | null; result: string | null; status: string }[],
): Standing[] {
  const rowsIn: GameRow[] = games.map((g) => ({ round: g.round, whiteId: g.whiteId, blackId: g.blackId, result: g.status === "PLAYING" ? null : g.result }));
  const ranked = standings(
    players.map((p) => ({ id: p.id, seed: p.seed || 9999 })),
    rowsIn,
    0,
  );
  const out = new Set(players.filter((p) => p.disqualified).map((p) => p.id));
  const ok = ranked.filter((r) => !out.has(r.id));
  const dq = ranked.filter((r) => out.has(r.id));
  ok.forEach((r, i) => (r.rank = i + 1));
  dq.forEach((r) => (r.rank = 0));
  return [...ok, ...dq];
}

async function tournamentLists() {
  const select = { include: { _count: { select: { players: true } } } } as const;
  const [upcoming, running, finished] = await Promise.all([
    prisma.swissTournament.findMany({ where: { status: "SCHEDULED", classSessionId: null }, orderBy: { startsAt: "asc" }, take: 20, ...select }),
    prisma.swissTournament.findMany({ where: { status: "RUNNING", classSessionId: null }, orderBy: { startsAt: "asc" }, ...select }),
    prisma.swissTournament.findMany({ where: { status: { in: ["FINISHED", "CANCELLED"] }, classSessionId: null }, orderBy: { startsAt: "desc" }, take: 20, ...select }),
  ]);
  return { upcoming, running, finished };
}

export async function listTournaments() {
  void tick().catch(() => undefined);
  const lists = await tournamentLists();
  if (lists.upcoming.length) return lists;
  // Nothing coming up: make the weekly ones now rather than at the next background check.
  await ensureScheduled().catch((e) => console.error("[swiss] schedule", e));
  return tournamentLists();
}

export type TournamentView = Awaited<ReturnType<typeof tournamentView>>;

/**
 * Performance rating of a tournament: the average rating of the
 * opponents actually played, plus 400 × (wins − losses) ÷ games. Byes don't count.
 */
export function performanceRating(games: { oppRating: number; score: number }[]): number | null {
  if (!games.length) return null;
  const avg = games.reduce((s, g) => s + g.oppRating, 0) / games.length;
  const diff = games.reduce((s, g) => s + (g.score === 1 ? 1 : g.score === 0 ? -1 : 0), 0);
  return Math.round(avg + (400 * diff) / games.length);
}

// ── The tournament as it is now, read once for everybody who is looking ──

type SnapPlayer = {
  id: string;
  userId: string;
  name: string;
  role: string;
  studentProfileId: string | null;
  rating: number;
  ratingAfter: number | null;
  seed: number;
  withdrawn: boolean;
  disqualified: boolean;
  /** The player's rating today for this kind of tournament, and whether an admin banned them. */
  liveRating: number | null;
  banned: boolean;
  /** In the Best SMC category: a student in an active batch who isn't Advanced. */
  smc: boolean;
  /** The Chocolate Point won here (only once the tournament is over). */
  choc: { firstPlace: boolean; bestSmc: boolean } | null;
};
type SnapGame = {
  id: string;
  round: number;
  board: number;
  whiteId: string;
  blackId: string | null;
  result: string | null;
  status: string;
  endReason: string | null;
  whiteRating: number | null;
  blackRating: number | null;
  whiteDiff: number | null;
  blackDiff: number | null;
  finishedAt: string | null;
};
type SnapChat = { id: string; userId: string; name: string; role: string; text: string; createdAt: string };
type SnapTournament = {
  id: string;
  name: string;
  kind: string;
  timeControl: string;
  rounds: number;
  currentRound: number;
  status: "SCHEDULED" | "RUNNING" | "FINISHED" | "CANCELLED";
  startsAt: string;
  finishedAt: string | null;
  roundStartedAt: string | null;
  maxPoints: number;
  note: string | null;
  classSessionId: string | null;
  version: number;
};
type Snapshot = ReturnType<typeof buildSnapshot>;

const REMOVED_NAME = "Removed player";
const iso = (x: string) => utcDate(x)!.toISOString();

function buildSnapshot(t: SnapTournament, players: SnapPlayer[], games: SnapGame[], chat: SnapChat[]) {
  const byId = new Map(players.map((p) => [p.id, p]));
  const byUser = new Map(players.map((p) => [p.userId, p]));
  const nameOf = (id: string) => byId.get(id)?.name ?? REMOVED_NAME;
  // Before the start everyone's rating today; afterwards the rating they started with, or have reached here.
  const ratingOf = (p: SnapPlayer) => (t.status === "SCHEDULED" ? (p.liveRating ?? p.rating) : (p.ratingAfter ?? p.rating));
  // Before the start nobody has points: the players are listed by rating, highest
  // first (whoever joined earlier if equal). That is also the order they start in.
  const order = t.status === "SCHEDULED" ? [...players].sort((a, b) => ratingOf(b) - ratingOf(a)).map((p, i) => ({ ...p, seed: i + 1 })) : players;
  const rows = rankPlayers(order, games);
  const atPairing = (g: SnapGame, id: string) => (g.whiteId === id ? g.whiteRating : g.blackRating) ?? byId.get(id)?.rating ?? 1500;
  const played = new Map<string, { oppRating: number; score: number }[]>();
  for (const g of games) {
    // No-shows and byes were not played over the board.
    if (!g.blackId || g.status !== "FINISHED" || !g.result || g.endReason === "noshow") continue;
    const w = g.result === "1-0" ? 1 : g.result === "0-1" ? 0 : 0.5;
    for (const [id, opp, sc] of [
      [g.whiteId, g.blackId, w],
      [g.blackId, g.whiteId, 1 - w],
    ] as const) {
      const list = played.get(id) ?? [];
      list.push({ oppRating: atPairing(g, opp), score: sc });
      played.set(id, list);
    }
  }
  const current = games.filter((g) => g.round === t.currentRound);
  const roundOver = t.status === "RUNNING" && !current.some((g) => g.status === "PLAYING");
  const lastEnd = Math.max(t.roundStartedAt ? utcDate(t.roundStartedAt)!.getTime() : 0, ...current.map((g) => (g.finishedAt ? utcDate(g.finishedAt)!.getTime() : 0)));
  return {
    version: t.version,
    at: Date.now(),
    status: t.status,
    byUser,
    current,
    games,
    tournament: {
      id: t.id,
      name: t.name,
      kind: t.kind,
      timeControl: t.timeControl,
      rounds: t.rounds,
      currentRound: t.currentRound,
      status: t.status,
      startsAt: iso(t.startsAt),
      finishedAt: t.finishedAt ? iso(t.finishedAt) : null,
      maxPoints: t.maxPoints,
      note: t.note,
      /** A class mini tournament: waits for the coach's Start, no leaderboard points. */
      classSessionId: t.classSessionId,
      /** New players may join. */
      canJoin: t.status === "SCHEDULED" || (t.status === "RUNNING" && canLateJoin(t.currentRound, t.rounds)),
      /** Players who left or missed a game may come back. */
      canRejoin: t.status === "RUNNING" && canRejoin(t.currentRound, t.rounds),
      nextRoundAt: roundOver && t.currentRound < t.rounds ? lastEnd + ROUND_BREAK_MS : null,
    },
    chat: chat.reverse().map((m) => ({ id: m.id, name: m.name, role: m.role, text: m.text, at: iso(m.createdAt), playerId: byUser.get(m.userId)?.id ?? null, userId: m.userId })),
    standings: rows.map((r) => {
      const p = byId.get(r.id)!;
      const mine = played.get(r.id) ?? [];
      return {
        id: r.id,
        rank: r.rank,
        name: p.name,
        role: p.role,
        rating: ratingOf(p),
        /** What this tournament did to their rating (null before their first rated game). */
        ratingDiff: p.ratingAfter === null ? null : p.ratingAfter - p.rating,
        score: r.score,
        buchholzCut1: r.buchholzCut1,
        buchholz: r.buchholz,
        sonnebornBerger: r.sonnebornBerger,
        wins: r.wins,
        withdrawn: p.withdrawn,
        disqualified: p.disqualified,
        banned: p.banned,
        smc: p.smc && !p.disqualified,
        bestSmc: !!p.choc?.bestSmc,
        chocolate: !!p.choc,
        points: p.studentProfileId && t.status === "FINISHED" && !t.classSessionId && !p.disqualified ? leaderboardPoints(r.score, t.rounds, t.maxPoints) : null,
        rounds: r.rounds.map((x) => ({ round: x.round, result: x.result, colour: x.colour, opponent: x.opponentId ? nameOf(x.opponentId) : null })),
        /** Performance rating over the games actually played (null before the first game). */
        performance: performanceRating(mine),
        gamesPlayed: mine.length,
        /** Share of those games won, in % (null before the first game). */
        winRate: mine.length ? Math.round((100 * mine.filter((x) => x.score === 1).length) / mine.length) : null,
      };
    }),
    gameList: games.map((g) => ({
      id: g.id,
      round: g.round,
      board: g.board,
      whiteId: g.whiteId,
      blackId: g.blackId,
      white: nameOf(g.whiteId),
      black: g.blackId ? nameOf(g.blackId) : null,
      whiteRating: atPairing(g, g.whiteId),
      blackRating: g.blackId ? atPairing(g, g.blackId) : 0,
      whiteDiff: g.whiteDiff,
      blackDiff: g.blackDiff,
      result: g.result,
      status: g.status,
      endReason: g.endReason,
    })),
  };
}

const snapState = globalThis as unknown as { __smcSwissSnaps?: { ready: Map<string, Snapshot>; loading: Map<string, { at: number; job: Promise<Snapshot | null> }> } };
const snaps = (snapState.__smcSwissSnaps ??= { ready: new Map(), loading: new Map() });

/** Everything about a tournament in a single database query (so it is all from the same moment). */
async function loadSnapshot(id: string): Promise<Snapshot | null> {
  const levels = [...ADVANCED_LEVELS];
  const rows = await prisma.$queryRaw<{ t: SnapTournament; players: SnapPlayer[]; games: SnapGame[]; chat: SnapChat[] }[]>`
    SELECT to_jsonb(t) AS t,
      (SELECT coalesce(jsonb_agg(to_jsonb(p) || jsonb_build_object('liveRating', CASE WHEN t.kind = 'BLITZ' THEN r."blitzRating" ELSE r.rating END, 'banned', r."bannedAt" IS NOT NULL,
          'smc', p.role = 'STUDENT' AND e.sid IS NOT NULL AND NOT coalesce(e.advanced, false),
          'choc', CASE WHEN c.id IS NULL THEN NULL ELSE jsonb_build_object('firstPlace', c."firstPlace", 'bestSmc', c."bestSmc") END) ORDER BY p."createdAt"), '[]'::jsonb)
         FROM swiss_players p LEFT JOIN swiss_ratings r ON r."userId" = p."userId"
         LEFT JOIN chocolate_tournament_points c ON c."swissTournamentId" = p."tournamentId" AND c."studentProfileId" = p."studentProfileId"
         LEFT JOIN (SELECT bs."studentProfileId" AS sid, bool_or(coalesce(b.level::text = ANY(${levels}), false) OR coalesce(sp.level::text = ANY(${levels}), false)) AS advanced
                      FROM batch_students bs JOIN batches b ON b.id = bs."batchId" AND b."isActive" JOIN student_profiles sp ON sp.id = bs."studentProfileId"
                      GROUP BY 1) e ON e.sid = p."studentProfileId"
         WHERE p."tournamentId" = t.id) AS players,
      (SELECT coalesce(jsonb_agg(to_jsonb(g) - 'moves' - 'fen' ORDER BY g.round, g.board), '[]'::jsonb)
         FROM swiss_games g WHERE g."tournamentId" = t.id) AS games,
      (SELECT coalesce(jsonb_agg(to_jsonb(c) ORDER BY c."createdAt" DESC), '[]'::jsonb)
         FROM (SELECT id, "userId", name, role, text, "createdAt" FROM swiss_chat_messages
               WHERE "tournamentId" = t.id AND NOT deleted ORDER BY "createdAt" DESC LIMIT ${CHAT_SHOWN}) c) AS chat
    FROM swiss_tournaments t WHERE t.id = ${id}`;
  const x = rows[0];
  if (!x) return null;
  const snap = buildSnapshot(x.t, x.players, x.games, x.chat);
  if (snaps.ready.size > 100) snaps.ready.clear();
  snaps.ready.set(id, snap);
  return snap;
}

/** The shared snapshot, read again only when the tournament changed. */
async function snapshot(id: string): Promise<Snapshot | null> {
  const asked = Date.now();
  for (let i = 0; i < 4; i++) {
    const known = knownVersion("tournament", id);
    const have = snaps.ready.get(id);
    if (have && known !== null && have.version >= known && Date.now() - have.at < 10_000) return have;
    const running = snaps.loading.get(id);
    if (!running) {
      const p = loadSnapshot(id).finally(() => snaps.loading.delete(id));
      snaps.loading.set(id, { at: Date.now(), job: p });
      return p;
    }
    // Someone else is reading it: good enough unless it began before the latest change.
    const s = await running.job;
    if (!s || running.at >= asked || (known !== null && s.version >= known)) return s;
  }
  return loadSnapshot(id);
}

/** A viewer's tournament username and ban, remembered for half a minute. */
const whoState = globalThis as unknown as { __smcSwissWho?: Map<string, { at: number; username: string | null; banned: boolean }> };
const whoCache = (whoState.__smcSwissWho ??= new Map());
async function whoIs(userId: string) {
  const hit = whoCache.get(userId);
  if (hit && Date.now() - hit.at < 30_000) return hit;
  const r = await prisma.swissRating.findUnique({ where: { userId }, select: { username: true, bannedAt: true } });
  const who = { at: Date.now(), username: r?.username ?? null, banned: !!r?.bannedAt };
  if (whoCache.size > 5000) whoCache.clear();
  whoCache.set(userId, who);
  return who;
}

export async function tournamentView(tournamentId: string, viewerUserId: string, viewerRole = "STUDENT") {
  void tick().catch(() => undefined);
  const [s, who] = await Promise.all([snapshot(tournamentId), whoIs(viewerUserId)]);
  if (!s) throw new TournamentError("Tournament not found.");
  const isAdmin = viewerRole === "ADMIN";
  /** Coaches keep order: they may remove a player while the tournament is on, and delete chat messages. */
  const isCoach = viewerRole === "TEACHER";
  const me = s.byUser.get(viewerUserId) ?? null;
  const myGame = me ? s.current.find((g) => g.whiteId === me.id || g.blackId === me.id) : undefined;
  return {
    serverNow: Date.now(),
    version: s.version,
    /** The viewer's tournament username (null until chosen; fixed once chosen). */
    myUsername: who.username,
    /** Banned by an admin: can't join or chat (class tournaments are not affected). */
    banned: who.banned && !s.tournament.classSessionId,
    tournament: s.tournament,
    me: me
      ? {
          playerId: me.id,
          withdrawn: me.withdrawn,
          disqualified: me.disqualified,
          gameId: myGame && myGame.blackId ? myGame.id : null,
          gamePlaying: myGame?.status === "PLAYING",
          /** Lost this round by not making the first move in time. */
          missed: myGame?.endReason === "noshow" && (myGame.result === "1-0" ? myGame.blackId : myGame.whiteId) === me.id,
          bye: myGame && !myGame.blackId ? (myGame.result === "half" ? ("half" as const) : ("full" as const)) : null,
        }
      : null,
    canModerate: isAdmin || isCoach,
    /** Players (and admins) may write in the chat; everyone can read it. */
    canChat: isAdmin || (!!me && !me.disqualified && !(who.banned && !s.tournament.classSessionId)),
    chat: s.chat.map(({ userId, ...m }) => ({ ...m, mine: userId === viewerUserId })),
    standings: s.standings.map((r) => ({ ...r, isMe: r.id === me?.id, banned: isAdmin && r.banned })),
    games: s.gameList,
  };
}

/** The games being played now: position, last move and clocks, for the small boards. */
export async function liveBoards(tournamentId: string) {
  const s = await snapshot(tournamentId);
  const ids = s && s.status === "RUNNING" ? s.current.filter((g) => g.blackId && g.status === "PLAYING").map((g) => g.id) : [];
  const hot = (await Promise.all(ids.map((id) => getGame(id).catch(() => null)))).filter((h): h is HotGame => !!h);
  const now = Date.now();
  // Games without a move here lately might be played through another server: look, behind the scenes.
  const quiet = hot.filter((h) => now - h.playedAt > 20_000 && now - h.checkedAt > 3000);
  if (quiet.length) {
    for (const h of quiet) h.checkedAt = now;
    void prisma.swissGame
      .findMany({ where: { id: { in: quiet.map((h) => h.row.id) } } })
      .then((rows) => rows.forEach((r) => { const h = peekGame(r.id); if (h) adopt(h, r); }))
      .catch(() => undefined);
  }
  return {
    serverNow: now,
    boards: hot
      .filter((h) => h.row.status === "PLAYING")
      .map((h) => {
        const c = clocksAt(clockOf(h.row), now);
        const last = h.row.moves.slice(h.row.moves.lastIndexOf(" ") + 1);
        return { id: h.row.id, fen: h.row.fen, last: last.slice(0, 4), whiteMs: c.whiteMs, blackMs: c.blackMs, running: c.running };
      }),
  };
}

export type LiveBoards = Awaited<ReturnType<typeof liveBoards>>;
export type GameView = Awaited<ReturnType<typeof gameView>>;

export async function gameView(gameId: string, viewerUserId: string) {
  const h = await getGame(gameId);
  if (!h) throw new TournamentError("Game not found.");
  recheckLater(h);
  return { ...publicState(h), side: sideOf(h, viewerUserId) };
}

// ─── Ratings ─────────────────────────────────────────────────────────────────

/** The SMC rating lists, one for Rapid and one for Blitz: everyone who has played a rated tournament game of that kind, best first. */
export async function ratingList(viewerUserId: string) {
  const rows = await prisma.swissRating.findMany({
    where: { OR: [{ rapidGames: { gt: 0 } }, { blitzGames: { gt: 0 } }], username: { not: null }, bannedAt: null },
    select: { userId: true, username: true, rapidRating: true, rapidGames: true, blitzRating: true, blitzGames: true },
  });
  const listOf = (kind: "RAPID" | "BLITZ") => {
    const list = rows
      .map((r) => ({ userId: r.userId, name: r.username!, rating: kind === "BLITZ" ? r.blitzRating : r.rapidRating, games: kind === "BLITZ" ? r.blitzGames : r.rapidGames }))
      .filter((r) => r.games > 0)
      .sort((a, b) => b.rating - a.rating || b.games - a.games || a.name.localeCompare(b.name))
      .map(({ userId, ...r }, i) => ({ rank: i + 1, ...r, isMe: userId === viewerUserId }));
    return { top: list.slice(0, 50), me: list.find((r) => r.isMe) ?? null, total: list.length };
  };
  return { rapid: listOf("RAPID"), blitz: listOf("BLITZ") };
}

// ─── Fair play: bans ─────────────────────────────────────────────────────────

/**
 * Ban a player for cheating: they are disqualified from the tournament the
 * admin is looking at and from every one being played now (their game is
 * lost), taken off the coming ones, and can't join or chat until unbanned.
 */
export async function banPlayer(playerId: string, reason: string, adminUserId: string) {
  const p = await prisma.swissPlayer.findUnique({ where: { id: playerId }, select: { userId: true, name: true, user: { select: { role: true } } } });
  if (!p) throw new TournamentError("Player not found.");
  if (p.user.role === "ADMIN") throw new TournamentError("An admin can't be banned.");
  const data = { bannedAt: new Date(), banReason: reason.replace(/\s+/g, " ").trim().slice(0, 300) || "Cheating", bannedByUserId: adminUserId };
  await prisma.swissRating.upsert({ where: { userId: p.userId }, create: { userId: p.userId, ...data }, update: data });
  whoCache.delete(p.userId);
  const [out, coming] = await Promise.all([
    prisma.swissPlayer.findMany({
      where: { userId: p.userId, disqualified: false, OR: [{ id: playerId }, { tournament: { status: "RUNNING", classSessionId: null } }], NOT: { tournament: { status: "SCHEDULED" } } },
      select: { id: true },
    }),
    prisma.swissPlayer.findMany({ where: { userId: p.userId, tournament: { status: "SCHEDULED", classSessionId: null } }, select: { id: true, tournamentId: true } }),
  ]);
  for (const x of out) await setDisqualified(x.id, true);
  if (coming.length) {
    await prisma.swissPlayer.deleteMany({ where: { id: { in: coming.map((x) => x.id) } } });
    for (const x of coming) await bumpTournament(x.tournamentId);
  }
}

/** Lift a ban. Results they were disqualified from stay that way (undo those one by one). */
export async function unbanUser(userId: string) {
  await prisma.swissRating.updateMany({ where: { userId }, data: { bannedAt: null, banReason: null, bannedByUserId: null } });
  whoCache.delete(userId);
}

export async function listBanned() {
  const rows = await prisma.swissRating.findMany({
    where: { bannedAt: { not: null } },
    orderBy: { bannedAt: "desc" },
    select: { userId: true, username: true, bannedAt: true, banReason: true, user: { select: { name: true } } },
  });
  return rows.map((r) => ({ userId: r.userId, username: r.username ?? r.user.name, name: r.user.name, reason: r.banReason ?? "", at: r.bannedAt!.toISOString() }));
}

// ─── Admin ───────────────────────────────────────────────────────────────────

export async function createTournament(input: { name: string; kind: Kind; timeControl: string; rounds: number; startsAt: Date; createdByUserId: string }) {
  const tc = parseTimeControl(input.timeControl);
  if (!tc) throw new TournamentError("Time control must look like 8+0 or 3+1.");
  if (!(input.rounds >= 1 && input.rounds <= 15)) throw new TournamentError("Rounds must be between 1 and 15.");
  if (!(input.startsAt.getTime() > Date.now() - 60_000)) throw new TournamentError("Pick a start time in the future.");
  const settings = await getSettings();
  const t = await prisma.swissTournament.create({
    data: {
      name: input.name.trim() || slotName(input.kind, input.timeControl, input.startsAt),
      kind: input.kind,
      timeControl: input.timeControl,
      limitSec: tc.limitSec,
      incrementSec: tc.incrementSec,
      rounds: input.rounds,
      startsAt: input.startsAt,
      maxPoints: input.kind === "BLITZ" ? settings.blitzPoints : settings.rapidPoints,
      createdByUserId: input.createdByUserId,
    },
  });
  wakeSoon();
  return t;
}

export async function updateScheduled(id: string, input: { name: string; kind: Kind; timeControl: string; rounds: number; startsAt: Date }) {
  const tc = parseTimeControl(input.timeControl);
  if (!tc) throw new TournamentError("Time control must look like 8+0 or 3+1.");
  if (!(input.rounds >= 1 && input.rounds <= 15)) throw new TournamentError("Rounds must be between 1 and 15.");
  const settings = await getSettings();
  await withTournamentLock(id, async (tx) => {
    const t = await tx.swissTournament.findUnique({ where: { id } });
    if (!t || t.status !== "SCHEDULED") throw new TournamentError("Only a tournament that hasn't started can be changed.");
    await tx.swissTournament.update({
      where: { id },
      data: {
        name: input.name.trim() || t.name,
        kind: input.kind,
        timeControl: input.timeControl,
        limitSec: tc.limitSec,
        incrementSec: tc.incrementSec,
        rounds: input.rounds,
        startsAt: input.startsAt,
        maxPoints: input.kind === "BLITZ" ? settings.blitzPoints : settings.rapidPoints,
      },
    });
  });
  await bumpTournament(id);
  wakeSoon();
}

export async function cancelTournament(id: string, note: string) {
  await withTournamentLock(id, async (tx) => {
    const t = await tx.swissTournament.findUnique({ where: { id } });
    if (!t || t.status === "FINISHED" || t.status === "CANCELLED") throw new TournamentError("This tournament is already over.");
    await tx.swissGame.updateMany({ where: { tournamentId: id, status: "PLAYING" }, data: { status: "FINISHED", endReason: "admin", finishedAt: new Date(), version: { increment: 1 } } });
    await tx.swissTournament.update({ where: { id }, data: { status: "CANCELLED", note: note.trim() || "Cancelled by the academy.", finishedAt: new Date() } });
  });
  await recheckTournamentGames(id);
  await prisma.tournamentScore.deleteMany({ where: { swissTournamentId: id } });
  await bumpTournament(id);
}

/** Class tournaments wait for the coach's Start: they "start" far in the future until then. */
const WAIT_FOR_COACH = new Date("2100-01-01T00:00:00Z");

/** A mini tournament inside a live class, open for the class to join until the coach starts it. */
// ─── Chat ────────────────────────────────────────────────────────────────────

const CHAT_SHOWN = 80;
export const CHAT_MAX_LEN = 200;

/** Write in a tournament's chat: players who joined (not disqualified) and admins. */
export async function postChat(tournamentId: string, viewer: Viewer, raw: string) {
  const text = raw.replace(/\s+/g, " ").trim();
  if (!text) throw new TournamentError("Type a message first.");
  if (text.length > CHAT_MAX_LEN) throw new TournamentError(`Keep messages under ${CHAT_MAX_LEN} characters.`);
  const [t, player, who] = await Promise.all([
    prisma.swissTournament.findUnique({ where: { id: tournamentId }, select: { id: true, status: true, classSessionId: true } }),
    prisma.swissPlayer.findUnique({ where: { tournamentId_userId: { tournamentId, userId: viewer.id } }, select: { name: true, disqualified: true } }),
    whoIs(viewer.id),
  ]);
  if (!t) throw new TournamentError("Tournament not found.");
  if (t.status === "CANCELLED") throw new TournamentError("This tournament was cancelled.");
  if (viewer.role !== "ADMIN" && (!player || player.disqualified)) throw new TournamentError("Join the tournament to chat.");
  if (viewer.role !== "ADMIN" && who.banned && !t.classSessionId) throw new TournamentError(BANNED_MESSAGE);
  // No flooding: one message every 2 seconds, 60 per tournament.
  const [last, count] = await Promise.all([
    prisma.swissChatMessage.findFirst({ where: { tournamentId, userId: viewer.id }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
    prisma.swissChatMessage.count({ where: { tournamentId, userId: viewer.id } }),
  ]);
  if (last && Date.now() - last.createdAt.getTime() < 2000) throw new TournamentError("Slow down a little.");
  if (count >= 60) throw new TournamentError("You have sent the most messages allowed in this tournament.");
  await prisma.swissChatMessage.create({
    data: { tournamentId, userId: viewer.id, name: player?.name ?? who.username ?? viewer.name, role: viewer.role, text },
  });
  await bumpSoon(tournamentId);
}

/** Admin: hide a chat message. */
export async function deleteChat(messageId: string) {
  const m = await prisma.swissChatMessage.update({ where: { id: messageId }, data: { deleted: true }, select: { tournamentId: true } });
  await bumpTournament(m.tournamentId);
}

// ─── Next tournament (the floating bar in the portals) ──────────────────────

/** The next open tournament (running, or the soonest scheduled one), and whether the viewer is in it. */
export async function nextTournament(userId: string) {
  const t =
    (await prisma.swissTournament.findFirst({ where: { status: "RUNNING", classSessionId: null }, orderBy: { startsAt: "asc" } })) ??
    (await prisma.swissTournament.findFirst({ where: { status: "SCHEDULED", classSessionId: null, startsAt: { gt: new Date(Date.now() - 60_000) } }, orderBy: { startsAt: "asc" } }));
  if (!t) return null;
  const [players, me] = await Promise.all([
    prisma.swissPlayer.count({ where: { tournamentId: t.id, withdrawn: false, disqualified: false } }),
    prisma.swissPlayer.findUnique({ where: { tournamentId_userId: { tournamentId: t.id, userId } }, select: { withdrawn: true, disqualified: true } }),
  ]);
  return {
    id: t.id,
    name: t.name,
    kind: t.kind,
    timeControl: t.timeControl,
    rounds: t.rounds,
    status: t.status,
    startsAt: t.startsAt.toISOString(),
    players,
    joined: !!me && !me.withdrawn && !me.disqualified,
    /** Left (or missed a game) and can still come back. */
    left: !!me && me.withdrawn && !me.disqualified && t.status === "RUNNING" && canRejoin(t.currentRound, t.rounds),
    serverNow: Date.now(),
  };
}

export async function createClassTournament(input: { classSessionId: string; name: string; timeControl: string; rounds: number; createdByUserId: string }) {
  const tc = parseTimeControl(input.timeControl);
  if (!tc) throw new TournamentError("Time control must look like 3+2 or 5+0.");
  if (!(input.rounds >= 1 && input.rounds <= 9)) throw new TournamentError("Rounds must be between 1 and 9.");
  const open = await prisma.swissTournament.findFirst({ where: { classSessionId: input.classSessionId, status: { in: ["SCHEDULED", "RUNNING"] } }, select: { id: true } });
  if (open) throw new TournamentError("Finish or cancel the current class tournament first.");
  return prisma.swissTournament.create({
    data: {
      name: input.name,
      kind: tc.limitSec >= 8 * 60 ? "RAPID" : "BLITZ",
      timeControl: input.timeControl,
      limitSec: tc.limitSec,
      incrementSec: tc.incrementSec,
      rounds: input.rounds,
      startsAt: WAIT_FOR_COACH,
      maxPoints: 0,
      classSessionId: input.classSessionId,
      createdByUserId: input.createdByUserId,
    },
  });
}

/** The class's current (or latest) mini tournament. */
export async function classTournamentFor(classSessionId: string) {
  return prisma.swissTournament.findFirst({ where: { classSessionId }, orderBy: { createdAt: "desc" }, select: { id: true, status: true } });
}

export async function startNow(id: string) {
  await prisma.swissTournament.updateMany({ where: { id, status: "SCHEDULED" }, data: { startsAt: new Date() } });
  wakeSoon();
  await tick(true);
}

/** Admin sets (or corrects) a game result. */
export async function setResult(gameId: string, result: "1-0" | "0-1" | "1/2-1/2") {
  const g = await prisma.swissGame.findUnique({ where: { id: gameId } });
  if (!g || !g.blackId) throw new TournamentError("Game not found.");
  const ended = await endGame(gameId, () => ({ result, reason: "admin" }), Date.now(), { manual: true });
  if (!ended) {
    await changeGame(gameId, () => ({ patch: { result, endReason: "admin", manual: true }, value: true }));
    await bumpTournament(g.tournamentId);
  }
  const t = await prisma.swissTournament.findUnique({ where: { id: g.tournamentId }, select: { status: true } });
  if (t?.status === "FINISHED") await awardPoints(g.tournamentId);
}

/** Fair play: remove a player from pairing, ranking and points (or undo it). */
/**
 * A coach takes a player out of a tournament that hasn't finished. Coaches can't remove
 * other coaches or admins; bringing a player back is up to an admin.
 */
export async function removeByCoach(playerId: string) {
  const p = await prisma.swissPlayer.findUnique({ where: { id: playerId }, select: { role: true, disqualified: true, tournament: { select: { status: true } } } });
  if (!p) throw new TournamentError("Player not found.");
  if (p.role !== "STUDENT") throw new TournamentError("Coaches can remove students only. Please ask an admin.");
  if (p.tournament.status !== "SCHEDULED" && p.tournament.status !== "RUNNING") throw new TournamentError("This tournament is over. Please ask an admin.");
  if (!p.disqualified) await setDisqualified(playerId, true);
}

export async function setDisqualified(playerId: string, disqualified: boolean) {
  const p = await prisma.swissPlayer.update({ where: { id: playerId }, data: { disqualified } });
  if (disqualified) {
    // An unfinished game is lost.
    await giveUpGame(p.tournamentId, p.id, "admin");
  }
  const t = await prisma.swissTournament.findUnique({ where: { id: p.tournamentId }, select: { status: true } });
  if (t?.status === "FINISHED") await awardPoints(p.tournamentId);
  await bumpTournament(p.tournamentId);
}

export async function saveSettings(input: { enabled: boolean; rapidPoints: number; blitzPoints: number; daysAhead: number; slots: Slot[] }) {
  const slots = parseSlots(input.slots);
  if (slots.length !== input.slots.length) throw new TournamentError("Check the schedule: each slot needs a day, a time (HH:MM), a time control like 8+0 and 1–15 rounds.");
  if (new Set(slots.map((s) => s.key)).size !== slots.length) throw new TournamentError("Two schedule slots have the same key.");
  const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(n)));
  await prisma.swissSettings.upsert({
    where: { id: 1 },
    create: {
      id: 1,
      enabled: input.enabled,
      slots: slots as unknown as Prisma.InputJsonValue,
      rapidPoints: clamp(input.rapidPoints, 0, 100),
      blitzPoints: clamp(input.blitzPoints, 0, 100),
      daysAhead: clamp(input.daysAhead, 1, 28),
    },
    update: {
      enabled: input.enabled,
      slots: slots as unknown as Prisma.InputJsonValue,
      rapidPoints: clamp(input.rapidPoints, 0, 100),
      blitzPoints: clamp(input.blitzPoints, 0, 100),
      daysAhead: clamp(input.daysAhead, 1, 28),
    },
  });
  await resyncSchedule();
}

/** Used by the stream route to check a tournament exists. */
export async function tournamentVersion(id: string) {
  const known = knownVersion("tournament", id);
  if (known !== null) return known;
  return (await prisma.swissTournament.findUnique({ where: { id }, select: { version: true } }))?.version ?? null;
}

export { replay };
