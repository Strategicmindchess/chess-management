import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { bumpTournament, notify } from "@/lib/tournaments/live";
import { leaderboardPoints, pairingInput, pairRound, standings, type GameRow, type Standing } from "@/lib/tournaments/swiss";
import {
  applyMove,
  checkFlag,
  clocksAt,
  firstMoveDeadline,
  FIRST_MOVE_MS,
  other,
  parseTimeControl,
  replay,
  sanList,
  sideToMove,
  START_FEN,
  toPgn,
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

/**
 * The player's own SMC tournament rating (no Lichess/Chess.com account is
 * involved), and their student profile if they have one.
 */
async function ratingFor(userId: string) {
  const [r, sp] = await Promise.all([
    prisma.swissRating.findUnique({ where: { userId }, select: { rating: true, username: true } }),
    prisma.studentProfile.findUnique({ where: { userId }, select: { id: true } }),
  ]);
  return { rating: r?.rating ?? 1500, username: r?.username ?? null, studentProfileId: sp?.id ?? null };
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

async function rateGame(whiteId: string, blackId: string, result: string) {
  const score = result === "1-0" ? 1 : result === "0-1" ? 0 : 0.5;
  const players = await prisma.swissPlayer.findMany({ where: { id: { in: [whiteId, blackId] } }, select: { id: true, userId: true } });
  const w = players.find((p) => p.id === whiteId);
  const b = players.find((p) => p.id === blackId);
  if (!w || !b) return;
  await prisma.$transaction(async (tx) => {
    const [rw, rb] = await Promise.all([
      tx.swissRating.upsert({ where: { userId: w.userId }, create: { userId: w.userId }, update: {} }),
      tx.swissRating.upsert({ where: { userId: b.userId }, create: { userId: b.userId }, update: {} }),
    ]);
    await tx.swissRating.update({ where: { userId: w.userId }, data: { rating: Math.max(100, rw.rating + eloChange(rw.rating, rb.rating, score, rw.games)), games: { increment: 1 } } });
    await tx.swissRating.update({ where: { userId: b.userId }, data: { rating: Math.max(100, rb.rating + eloChange(rb.rating, rw.rating, 1 - score, rb.games)), games: { increment: 1 } } });
  });
}

/** Late joining is allowed until more than half of the rounds have started (as on Lichess). */
export const canLateJoin = (currentRound: number, rounds: number) => currentRound <= Math.floor(rounds / 2);

export async function join(tournamentId: string, viewer: Viewer, opts: { classMember?: boolean } = {}) {
  // Read before taking the lock: inside the transaction only `tx` may be used.
  const { rating, username, studentProfileId } = await ratingFor(viewer.id);
  if (!username) throw new UsernameRequired();
  await withTournamentLock(tournamentId, async (tx) => {
    const t = await tx.swissTournament.findUnique({ where: { id: tournamentId } });
    if (!t) throw new TournamentError("Tournament not found.");
    if (t.classSessionId && !opts.classMember) throw new TournamentError("This tournament is for one class only.");
    if (t.status === "FINISHED" || t.status === "CANCELLED") throw new TournamentError("This tournament is over.");
    if (t.status === "RUNNING" && !canLateJoin(t.currentRound, t.rounds)) throw new TournamentError("Joining has closed: more than half the rounds have started.");
    const existing = await tx.swissPlayer.findUnique({ where: { tournamentId_userId: { tournamentId, userId: viewer.id } } });
    if (existing?.disqualified) throw new TournamentError("You can't rejoin this tournament.");
    if (existing) {
      if (existing.withdrawn || existing.name !== username) await tx.swissPlayer.update({ where: { id: existing.id }, data: { withdrawn: false, name: username } });
      return;
    }
    const count = await tx.swissPlayer.count({ where: { tournamentId } });
    const p = await tx.swissPlayer.create({
      data: {
        tournamentId,
        userId: viewer.id,
        name: username,
        role: viewer.role,
        studentProfileId,
        rating,
        joinedRound: t.currentRound,
        seed: t.status === "RUNNING" ? count + 1 : 0,
      },
    });
    // Joining during a round: half a point for that round (once).
    if (t.status === "RUNNING" && t.currentRound >= 1) {
      await tx.swissGame.create({
        data: { tournamentId, round: t.currentRound, board: 999, whiteId: p.id, status: "BYE", result: "half", endReason: "half", finishedAt: new Date() },
      });
    }
  });
  await bumpTournament(tournamentId);
  wakeSoon();
}

export async function withdraw(tournamentId: string, userId: string) {
  const p = await prisma.swissPlayer.findUnique({ where: { tournamentId_userId: { tournamentId, userId } } });
  if (!p) return;
  const t = await prisma.swissTournament.findUnique({ where: { id: tournamentId }, select: { status: true } });
  if (t?.status === "SCHEDULED") await prisma.swissPlayer.delete({ where: { id: p.id } });
  else await prisma.swissPlayer.update({ where: { id: p.id }, data: { withdrawn: true } });
  await bumpTournament(tournamentId);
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

async function startTournament(tx: Tx, t: { id: string; rounds: number }, now: Date) {
  const players = await tx.swissPlayer.findMany({ where: { tournamentId: t.id, withdrawn: false, disqualified: false }, orderBy: [{ rating: "desc" }, { createdAt: "asc" }] });
  if (players.length < 2) {
    await tx.swissTournament.update({ where: { id: t.id }, data: { status: "CANCELLED", note: "Not enough players joined (at least 2 are needed).", finishedAt: now } });
    return;
  }
  for (let i = 0; i < players.length; i++) await tx.swissPlayer.update({ where: { id: players[i].id }, data: { seed: i + 1 } });
  await tx.swissTournament.update({
    where: { id: t.id },
    data: { status: "RUNNING", rounds: effectiveRounds(t.rounds, players.length), currentRound: 0 },
  });
  await pairNextRound(tx, t.id, now);
}

async function pairNextRound(tx: Tx, tournamentId: string, now: Date) {
  const t = await tx.swissTournament.findUniqueOrThrow({ where: { id: tournamentId } });
  const round = t.currentRound + 1;
  const [all, games] = await Promise.all([
    tx.swissPlayer.findMany({ where: { tournamentId } }),
    tx.swissGame.findMany({ where: { tournamentId }, select: { round: true, whiteId: true, blackId: true, result: true } }),
  ]);
  const active = all.filter((p) => !p.withdrawn && !p.disqualified);
  // Someone who already has a result this round (late-join half point) sits it out.
  const hasRow = new Set(games.filter((g) => g.round === round).flatMap((g) => [g.whiteId, g.blackId]));
  const toPair = active.filter((p) => !hasRow.has(p.id));
  const input = pairingInput(all.map((p) => ({ id: p.id, seed: p.seed || 9999 })), games).filter((x) => toPair.some((p) => p.id === x.id));
  const pairs = pairRound(input);
  const ms = t.limitSec * 1000;
  let board = 0;
  for (const p of pairs) {
    board++;
    await tx.swissGame.create({
      data: p.black
        ? { tournamentId, round, board, whiteId: p.white, blackId: p.black, status: "PLAYING", whiteMs: ms, blackMs: ms, turnStartedAt: now, fen: START_FEN }
        : { tournamentId, round, board, whiteId: p.white, status: "BYE", result: "bye", endReason: "bye", finishedAt: now },
    });
  }
  await tx.swissTournament.update({ where: { id: tournamentId }, data: { currentRound: round, roundStartedAt: now } });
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
    await pairNextRound(tx, tournamentId, now);
    return true;
  });
}

// ─── Games ───────────────────────────────────────────────────────────────────

type GameRowDb = Prisma.SwissGameGetPayload<object>;

const clockOf = (g: GameRowDb) => ({
  moves: g.moves ? g.moves.split(" ") : [],
  whiteMs: g.whiteMs,
  blackMs: g.blackMs,
  turnStartedAt: g.turnStartedAt.getTime(),
});

/** Ends a game (if it is still being played). Returns false if it changed meanwhile. */
async function endGame(g: GameRowDb, end: GameEnd, now: number, extra: Partial<{ whiteMs: number; blackMs: number; manual: boolean }> = {}) {
  const c = clocksAt(clockOf(g), now);
  const res = await prisma.swissGame.updateMany({
    where: { id: g.id, version: g.version, status: "PLAYING" },
    data: {
      status: "FINISHED",
      result: end.result,
      endReason: end.reason,
      whiteMs: extra.whiteMs ?? c.whiteMs,
      blackMs: extra.blackMs ?? c.blackMs,
      drawOffer: null,
      finishedAt: new Date(now),
      version: { increment: 1 },
      ...(extra.manual ? { manual: true } : {}),
    },
  });
  if (res.count === 0) return false;
  notify("game", g.id, g.version + 1);
  // Games that really took place count for the SMC rating.
  if (g.blackId && end.reason !== "noshow" && end.reason !== "admin") await rateGame(g.whiteId, g.blackId, end.result).catch((e) => console.error("[swiss] rating", e));
  // A player who never made their first move leaves the tournament (they can rejoin).
  if (end.reason === "noshow") {
    const loser = end.result === "1-0" ? g.blackId : g.whiteId;
    if (loser) await prisma.swissPlayer.update({ where: { id: loser }, data: { withdrawn: true } });
  }
  await bumpTournament(g.tournamentId);
  wakeSoon();
  return true;
}

async function loadGameForUser(gameId: string, userId: string) {
  const g = await prisma.swissGame.findUnique({ where: { id: gameId } });
  if (!g || !g.blackId) throw new TournamentError("Game not found.");
  const players = await prisma.swissPlayer.findMany({ where: { id: { in: [g.whiteId, g.blackId] } }, select: { id: true, userId: true } });
  const white = players.find((p) => p.id === g.whiteId)!;
  const black = players.find((p) => p.id === g.blackId)!;
  const side: Side | null = white.userId === userId ? "white" : black.userId === userId ? "black" : null;
  return { g, side };
}

export async function playMove(gameId: string, userId: string, uci: string) {
  const { g, side } = await loadGameForUser(gameId, userId);
  if (!side) throw new TournamentError("You are not playing this game.");
  if (g.status !== "PLAYING") return { ok: false as const, error: "The game is over." };
  const clock = clockOf(g);
  if (sideToMove(clock.moves.length) !== side) return { ok: false as const, error: "It's not your turn." };
  const t = await prisma.swissTournament.findUniqueOrThrow({ where: { id: g.tournamentId }, select: { incrementSec: true } });
  const now = Date.now();
  const out = applyMove(clock, uci, now, t.incrementSec * 1000);
  if (!out.ok) {
    if (out.flagged) await endGame(g, out.flagged, now);
    return { ok: false as const, error: out.error };
  }
  const res = await prisma.swissGame.updateMany({
    where: { id: g.id, version: g.version, status: "PLAYING" },
    data: {
      moves: out.moves.join(" "),
      fen: out.fen,
      whiteMs: out.whiteMs,
      blackMs: out.blackMs,
      turnStartedAt: new Date(out.turnStartedAt),
      // A move declines the opponent's draw offer; your own offer stays.
      drawOffer: g.drawOffer === side ? side : null,
      version: { increment: 1 },
      ...(out.end ? { status: "FINISHED", result: out.end.result, endReason: out.end.reason, finishedAt: new Date(now), drawOffer: null } : {}),
    },
  });
  if (res.count === 0) return { ok: false as const, error: "The position changed. Try again." };
  notify("game", g.id, g.version + 1);
  if (out.end) {
    await rateGame(g.whiteId, g.blackId!, out.end.result).catch((e) => console.error("[swiss] rating", e));
    await bumpTournament(g.tournamentId);
    wakeSoon();
  }
  return { ok: true as const };
}

export async function gameCommand(gameId: string, userId: string, cmd: "resign" | "draw-offer" | "draw-decline" | "flag") {
  const { g, side } = await loadGameForUser(gameId, userId);
  if (g.status !== "PLAYING") return;
  const now = Date.now();
  if (cmd === "flag") {
    // Anyone watching may ask the server to check the clock.
    const end = checkFlag(clockOf(g), now);
    if (end) await endGame(g, end, now);
    return;
  }
  if (!side) throw new TournamentError("You are not playing this game.");
  if (cmd === "resign") {
    await endGame(g, { result: side === "white" ? "0-1" : "1-0", reason: "resign" }, now);
    return;
  }
  if (cmd === "draw-offer") {
    if (g.drawOffer === other(side)) {
      await endGame(g, { result: "1/2-1/2", reason: "agreement" }, now);
      return;
    }
    if (clockOf(g).moves.length < 2) throw new TournamentError("You can offer a draw after the first moves.");
    await bumpGame(g, { drawOffer: side });
    return;
  }
  if (cmd === "draw-decline" && g.drawOffer === other(side)) await bumpGame(g, { drawOffer: null });
}

async function bumpGame(g: GameRowDb, data: Prisma.SwissGameUpdateManyMutationInput) {
  const res = await prisma.swissGame.updateMany({ where: { id: g.id, version: g.version }, data: { ...data, version: { increment: 1 } } });
  if (res.count) notify("game", g.id, g.version + 1);
}

// ─── The background tick ─────────────────────────────────────────────────────

const tickState = globalThis as unknown as { __smcSwissTick?: { running: boolean; startedAt: number; nextWake: number; lastSchedule: number } };
const ts = (tickState.__smcSwissTick ??= { running: false, startedAt: 0, nextWake: 0, lastSchedule: 0 });

/** Ask the tick loop to look again right away (something changed). */
export function wakeSoon() {
  ts.nextWake = 0;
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
    }
    const [due, running] = await Promise.all([
      prisma.swissTournament.findMany({ where: { status: "SCHEDULED", startsAt: { lte: now } }, select: { id: true } }),
      prisma.swissTournament.findMany({ where: { status: "RUNNING" }, select: { id: true } }),
    ]);
    if (running.length) {
      const playing = await prisma.swissGame.findMany({ where: { status: "PLAYING", tournamentId: { in: running.map((r) => r.id) } } });
      for (const g of playing) {
        const end = checkFlag(clockOf(g), nowMs);
        if (end) await endGame(g, end, nowMs).catch((e) => console.error("[swiss] end game", e));
      }
    }
    for (const t of [...due, ...running]) {
      const r = await advance(t.id, now).catch((e) => {
        console.error("[swiss] advance", e);
        return false;
      });
      if (r) await bumpTournament(t.id);
      if (r === "finished") await awardPoints(t.id).catch((e) => console.error("[swiss] points", e));
    }
    const stillRunning = await prisma.swissTournament.count({ where: { status: "RUNNING" } });
    if (stillRunning) ts.nextWake = Date.now() + 1000;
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
  const { rows } = await computeStandings(tournamentId);
  const players = await prisma.swissPlayer.findMany({
    where: { tournamentId, studentProfileId: { not: null }, disqualified: false },
    select: { id: true, studentProfileId: true },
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
  const touched = new Set([
    ...data.map((d) => d.studentProfileId),
    ...(await prisma.tournamentScore.findMany({ where: { swissTournamentId: tournamentId }, select: { studentProfileId: true } })).map((r) => r.studentProfileId),
  ]);
  await prisma.$transaction([
    prisma.tournamentScore.deleteMany({ where: { swissTournamentId: tournamentId } }),
    prisma.tournamentScore.createMany({ data }),
    prisma.swissTournament.update({ where: { id: tournamentId }, data: { pointsAwarded: true } }),
  ]);
  // Refresh the leaderboard for these students (needs the job queue; skip quietly without it).
  try {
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
  } catch (e) {
    console.warn("[swiss] could not queue a leaderboard refresh:", e);
  }
}

// ─── Views ───────────────────────────────────────────────────────────────────

export async function computeStandings(tournamentId: string) {
  const [players, games] = await Promise.all([
    prisma.swissPlayer.findMany({ where: { tournamentId } }),
    prisma.swissGame.findMany({ where: { tournamentId }, orderBy: [{ round: "asc" }, { board: "asc" }] }),
  ]);
  const rowsIn: GameRow[] = games.map((g) => ({ round: g.round, whiteId: g.whiteId, blackId: g.blackId, result: g.status === "PLAYING" ? null : g.result }));
  const ranked = standings(
    players.map((p) => ({ id: p.id, seed: p.seed || 9999 })),
    rowsIn,
    0,
  );
  // Disqualified players go to the bottom, unranked.
  const ok = ranked.filter((r) => !players.find((p) => p.id === r.id)?.disqualified);
  const dq = ranked.filter((r) => players.find((p) => p.id === r.id)?.disqualified);
  ok.forEach((r, i) => (r.rank = i + 1));
  dq.forEach((r) => (r.rank = 0));
  return { rows: [...ok, ...dq] as Standing[], players, games };
}

export async function listTournaments() {
  await ensureScheduled().catch((e) => console.error("[swiss] schedule", e));
  await tick().catch(() => undefined);
  const [upcoming, running, finished] = await Promise.all([
    prisma.swissTournament.findMany({ where: { status: "SCHEDULED", classSessionId: null }, orderBy: { startsAt: "asc" }, take: 20, include: { _count: { select: { players: true } } } }),
    prisma.swissTournament.findMany({ where: { status: "RUNNING", classSessionId: null }, orderBy: { startsAt: "asc" }, include: { _count: { select: { players: true } } } }),
    prisma.swissTournament.findMany({
      where: { status: { in: ["FINISHED", "CANCELLED"] }, classSessionId: null },
      orderBy: { startsAt: "desc" },
      take: 20,
      include: { _count: { select: { players: true } } },
    }),
  ]);
  return { upcoming, running, finished };
}

export type TournamentView = Awaited<ReturnType<typeof tournamentView>>;

/**
 * Performance rating of a tournament (as on Lichess): the average rating of the
 * opponents actually played, plus 400 × (wins − losses) ÷ games. Byes don't count.
 */
export function performanceRating(games: { oppRating: number; score: number }[]): number | null {
  if (!games.length) return null;
  const avg = games.reduce((s, g) => s + g.oppRating, 0) / games.length;
  const diff = games.reduce((s, g) => s + (g.score === 1 ? 1 : g.score === 0 ? -1 : 0), 0);
  return Math.round(avg + (400 * diff) / games.length);
}

export async function tournamentView(tournamentId: string, viewerUserId: string, viewerRole = "STUDENT") {
  void tick().catch(() => undefined);
  const t = await prisma.swissTournament.findUnique({ where: { id: tournamentId } });
  if (!t) throw new TournamentError("Tournament not found.");
  const [{ rows, players, games }, myUsername, chat] = await Promise.all([
    computeStandings(tournamentId),
    getTournamentUsername(viewerUserId),
    prisma.swissChatMessage.findMany({ where: { tournamentId, deleted: false }, orderBy: { createdAt: "desc" }, take: CHAT_SHOWN }),
  ]);
  const byId = new Map(players.map((p) => [p.id, p]));
  const me = players.find((p) => p.userId === viewerUserId) ?? null;
  const now = Date.now();
  const nameOf = (id: string | null) => (id ? byId.get(id)?.name ?? "?" : null);
  const myGame = me ? games.find((g) => g.round === t.currentRound && (g.whiteId === me.id || g.blackId === me.id)) : undefined;
  const lastEnd = Math.max(t.roundStartedAt?.getTime() ?? 0, ...games.filter((g) => g.round === t.currentRound).map((g) => g.finishedAt?.getTime() ?? 0));
  const roundOver = t.status === "RUNNING" && !games.some((g) => g.round === t.currentRound && g.status === "PLAYING");
  return {
    serverNow: now,
    version: t.version,
    /** The viewer's tournament username (null until chosen; fixed once chosen). */
    myUsername,
    tournament: {
      id: t.id,
      name: t.name,
      kind: t.kind,
      timeControl: t.timeControl,
      rounds: t.rounds,
      currentRound: t.currentRound,
      status: t.status,
      startsAt: t.startsAt.toISOString(),
      finishedAt: t.finishedAt?.toISOString() ?? null,
      maxPoints: t.maxPoints,
      note: t.note,
      /** A class mini tournament: waits for the coach's Start, no leaderboard points. */
      classSessionId: t.classSessionId,
      canJoin: t.status === "SCHEDULED" || (t.status === "RUNNING" && canLateJoin(t.currentRound, t.rounds)),
      nextRoundAt: roundOver && t.currentRound < t.rounds ? lastEnd + ROUND_BREAK_MS : null,
    },
    me: me
      ? {
          playerId: me.id,
          withdrawn: me.withdrawn,
          disqualified: me.disqualified,
          gameId: myGame && myGame.blackId ? myGame.id : null,
          gamePlaying: myGame?.status === "PLAYING",
          bye: myGame && !myGame.blackId ? (myGame.result === "half" ? "half" : "full") : null,
        }
      : null,
    /** Players (and admins) may write in the chat; everyone can read it. */
    canChat: viewerRole === "ADMIN" || (!!me && !me.disqualified),
    chat: chat.reverse().map((m) => ({ id: m.id, name: m.name, role: m.role, text: m.text, at: m.createdAt.toISOString(), mine: m.userId === viewerUserId })),
    standings: rows.map((r) => {
      const p = byId.get(r.id)!;
      const played = r.rounds
        .filter((x) => x.opponentId && (x.result === "W" || x.result === "L" || x.result === "D"))
        .map((x) => ({ oppRating: byId.get(x.opponentId!)?.rating ?? 1500, score: x.result === "W" ? 1 : x.result === "L" ? 0 : 0.5 }));
      return {
        id: r.id,
        rank: r.rank,
        name: p.name,
        role: p.role,
        rating: p.rating,
        score: r.score,
        buchholzCut1: r.buchholzCut1,
        buchholz: r.buchholz,
        sonnebornBerger: r.sonnebornBerger,
        wins: r.wins,
        withdrawn: p.withdrawn,
        disqualified: p.disqualified,
        isMe: p.userId === viewerUserId,
        points: p.studentProfileId && t.status === "FINISHED" && !t.classSessionId && !p.disqualified ? leaderboardPoints(r.score, t.rounds, t.maxPoints) : null,
        rounds: r.rounds.map((x) => ({ round: x.round, result: x.result, colour: x.colour, opponent: nameOf(x.opponentId) })),
        /** Performance rating over the games actually played (null before the first game). */
        performance: performanceRating(played),
        /** Games actually played over the board (byes and no-shows don't count). */
        gamesPlayed: played.length,
        /** Share of those games won, in % (null before the first game). */
        winRate: played.length ? Math.round((100 * played.filter((x) => x.score === 1).length) / played.length) : null,
      };
    }),
    games: games.map((g) => ({
      id: g.id,
      round: g.round,
      board: g.board,
      white: nameOf(g.whiteId)!,
      black: nameOf(g.blackId),
      whiteRating: byId.get(g.whiteId)?.rating ?? 0,
      blackRating: g.blackId ? byId.get(g.blackId)?.rating ?? 0 : 0,
      result: g.result,
      status: g.status,
      endReason: g.endReason,
    })),
  };
}

export type GameView = Awaited<ReturnType<typeof gameView>>;

export async function gameView(gameId: string, viewerUserId: string) {
  const g = await prisma.swissGame.findUnique({ where: { id: gameId } });
  if (!g || !g.blackId) throw new TournamentError("Game not found.");
  const [t, players] = await Promise.all([
    prisma.swissTournament.findUniqueOrThrow({ where: { id: g.tournamentId }, select: { id: true, name: true, timeControl: true, incrementSec: true, limitSec: true, rounds: true, currentRound: true, status: true, startsAt: true } }),
    prisma.swissPlayer.findMany({ where: { id: { in: [g.whiteId, g.blackId] } }, select: { id: true, userId: true, name: true, rating: true, role: true } }),
  ]);
  const white = players.find((p) => p.id === g.whiteId)!;
  const black = players.find((p) => p.id === g.blackId)!;
  const now = Date.now();
  const clock = clockOf(g);
  const c = g.status === "PLAYING" ? clocksAt(clock, now) : { whiteMs: g.whiteMs, blackMs: g.blackMs, running: null };
  const deadline = g.status === "PLAYING" ? firstMoveDeadline(clock) : null;
  const side: Side | null = white.userId === viewerUserId ? "white" : black.userId === viewerUserId ? "black" : null;
  const san = sanList(clock.moves);
  return {
    serverNow: now,
    id: g.id,
    version: g.version,
    tournament: { id: t.id, name: t.name, timeControl: t.timeControl, round: g.round, rounds: t.rounds, currentRound: t.currentRound, status: t.status },
    white: { name: white.name, rating: white.rating, role: white.role },
    black: { name: black.name, rating: black.rating, role: black.role },
    side,
    moves: clock.moves,
    san,
    fen: g.fen,
    status: g.status,
    result: g.result,
    endReason: g.endReason,
    drawOffer: g.drawOffer,
    whiteMs: c.whiteMs,
    blackMs: c.blackMs,
    running: c.running,
    firstMoveMs: deadline ? Math.max(0, deadline - now) : null,
    firstMoveTotalMs: FIRST_MOVE_MS,
    pgn:
      g.status === "FINISHED"
        ? toPgn(clock.moves, {
            Event: t.name,
            Site: "Strategic Mind Chess",
            Date: t.startsAt.toISOString().slice(0, 10).replace(/-/g, "."),
            Round: String(g.round),
            White: white.name,
            Black: black.name,
            Result: g.result === "1/2-1/2" ? "1/2-1/2" : g.result ?? "*",
            TimeControl: `${t.limitSec}+${t.incrementSec}`,
          })
        : null,
  };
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
  const [t, player, username] = await Promise.all([
    prisma.swissTournament.findUnique({ where: { id: tournamentId }, select: { id: true, status: true } }),
    prisma.swissPlayer.findUnique({ where: { tournamentId_userId: { tournamentId, userId: viewer.id } }, select: { name: true, disqualified: true } }),
    getTournamentUsername(viewer.id),
  ]);
  if (!t) throw new TournamentError("Tournament not found.");
  if (t.status === "CANCELLED") throw new TournamentError("This tournament was cancelled.");
  if (viewer.role !== "ADMIN" && (!player || player.disqualified)) throw new TournamentError("Join the tournament to chat.");
  // No flooding: one message every 2 seconds, 60 per tournament.
  const [last, count] = await Promise.all([
    prisma.swissChatMessage.findFirst({ where: { tournamentId, userId: viewer.id }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
    prisma.swissChatMessage.count({ where: { tournamentId, userId: viewer.id } }),
  ]);
  if (last && Date.now() - last.createdAt.getTime() < 2000) throw new TournamentError("Slow down a little.");
  if (count >= 60) throw new TournamentError("You have sent the most messages allowed in this tournament.");
  await prisma.swissChatMessage.create({
    data: { tournamentId, userId: viewer.id, name: player?.name ?? username ?? viewer.name, role: viewer.role, text },
  });
  await bumpTournament(tournamentId);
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
  if (g.status === "PLAYING") {
    await endGame(g, { result, reason: "admin" }, Date.now(), { manual: true });
  } else {
    await prisma.swissGame.update({ where: { id: gameId }, data: { result, endReason: "admin", manual: true, version: { increment: 1 } } });
    notify("game", g.id, g.version + 1);
    await bumpTournament(g.tournamentId);
  }
  const t = await prisma.swissTournament.findUnique({ where: { id: g.tournamentId }, select: { status: true } });
  if (t?.status === "FINISHED") await awardPoints(g.tournamentId);
}

/** Fair play: remove a player from pairing, ranking and points (or undo it). */
export async function setDisqualified(playerId: string, disqualified: boolean) {
  const p = await prisma.swissPlayer.update({ where: { id: playerId }, data: { disqualified } });
  if (disqualified) {
    // An unfinished game is lost.
    const g = await prisma.swissGame.findFirst({ where: { tournamentId: p.tournamentId, status: "PLAYING", OR: [{ whiteId: p.id }, { blackId: p.id }] } });
    if (g) await endGame(g, { result: g.whiteId === p.id ? "0-1" : "1-0", reason: "admin" }, Date.now(), { manual: true });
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

/** Used by the stream route to check a game exists. */
export async function gameVersion(gameId: string) {
  return (await prisma.swissGame.findUnique({ where: { id: gameId }, select: { version: true } }))?.version ?? null;
}
export async function tournamentVersion(id: string) {
  return (await prisma.swissTournament.findUnique({ where: { id }, select: { version: true } }))?.version ?? null;
}

export { replay };
