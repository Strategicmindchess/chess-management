import "server-only";

import { Chess } from "chess.js";
import { formatInTimeZone, fromZonedTime } from "date-fns-tz";
import { prisma } from "@/lib/prisma";
import { Prisma, type PuzzleComplexity } from "@/generated/prisma/client";
import { TIME_ZONE } from "@/lib/timezone";
import {
  COMPLEXITY_KEYS,
  DEFAULT_LEVELS,
  DEFAULT_MULTIPLIERS,
  LEVEL_KEYS,
  computePoints,
  type LevelKey,
  type PuzzleLevel,
} from "./config";

// ─── Settings ────────────────────────────────────────────────────────────────

export type PuzzleSettingsData = {
  systemEnabled: boolean;
  leaderboardEnabled: boolean;
  levels: PuzzleLevel[];
  multipliers: Record<PuzzleComplexity, number>;
  minAttemptsForAccuracyBadge: number;
};

function normaliseLevels(raw: unknown): PuzzleLevel[] {
  const list = Array.isArray(raw) ? (raw as Partial<PuzzleLevel>[]) : [];
  return DEFAULT_LEVELS.map((d) => {
    const s = list.find((l) => l?.key === d.key) ?? {};
    return {
      key: d.key,
      label: typeof s.label === "string" && s.label.trim() ? s.label.trim() : d.label,
      minRating: Number.isFinite(s.minRating) ? Number(s.minRating) : d.minRating,
      maxRating: Number.isFinite(s.maxRating) ? Number(s.maxRating) : d.maxRating,
      basePoints: Number.isFinite(s.basePoints) ? Number(s.basePoints) : d.basePoints,
      enabled: typeof s.enabled === "boolean" ? s.enabled : d.enabled,
    };
  });
}

function normaliseMultipliers(raw: unknown): Record<PuzzleComplexity, number> {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out = { ...DEFAULT_MULTIPLIERS };
  for (const k of COMPLEXITY_KEYS) {
    const v = Number(obj[k]);
    if (Number.isFinite(v) && v >= 0) out[k] = v;
  }
  return out;
}

// Settings change rarely; keep them for a short while so each move costs one
// fewer database round trip. Saving settings clears the cache.
let settingsCache: { at: number; data: PuzzleSettingsData } | null = null;
const SETTINGS_TTL_MS = 30_000;

export async function getPuzzleSettings(): Promise<PuzzleSettingsData> {
  if (settingsCache && Date.now() - settingsCache.at < SETTINGS_TTL_MS) return settingsCache.data;
  const data = await loadPuzzleSettings();
  settingsCache = { at: Date.now(), data };
  return data;
}

async function loadPuzzleSettings(): Promise<PuzzleSettingsData> {
  const row =
    (await prisma.puzzleSettings.findUnique({ where: { id: 1 } })) ??
    (await prisma.puzzleSettings.upsert({
      where: { id: 1 },
      update: {},
      create: { id: 1, levels: DEFAULT_LEVELS as unknown as Prisma.InputJsonValue, multipliers: DEFAULT_MULTIPLIERS },
    }));
  return {
    systemEnabled: row.systemEnabled,
    leaderboardEnabled: row.leaderboardEnabled,
    levels: normaliseLevels(row.levels),
    multipliers: normaliseMultipliers(row.multipliers),
    minAttemptsForAccuracyBadge: row.minAttemptsForAccuracyBadge,
  };
}

export async function savePuzzleSettings(actorUserId: string, next: PuzzleSettingsData) {
  settingsCache = null;
  const before = await loadPuzzleSettings();
  const levels = normaliseLevels(next.levels);
  for (const l of levels) {
    if (l.minRating > l.maxRating) throw new Error(`${l.label}: the lowest rating must not be above the highest.`);
    if (l.basePoints < 0) throw new Error(`${l.label}: base points cannot be negative.`);
  }
  const multipliers = normaliseMultipliers(next.multipliers);
  const minAttempts = Math.max(1, Math.round(Number(next.minAttemptsForAccuracyBadge) || 20));
  await prisma.$transaction([
    prisma.puzzleSettings.upsert({
      where: { id: 1 },
      update: {
        systemEnabled: !!next.systemEnabled,
        leaderboardEnabled: !!next.leaderboardEnabled,
        levels: levels as unknown as Prisma.InputJsonValue,
        multipliers,
        minAttemptsForAccuracyBadge: minAttempts,
      },
      create: {
        id: 1,
        systemEnabled: !!next.systemEnabled,
        leaderboardEnabled: !!next.leaderboardEnabled,
        levels: levels as unknown as Prisma.InputJsonValue,
        multipliers,
        minAttemptsForAccuracyBadge: minAttempts,
      },
    }),
    prisma.puzzleAuditLog.create({
      data: {
        actorUserId,
        action: "SETTINGS_UPDATED",
        details: { before, after: { ...next, levels, multipliers, minAttemptsForAccuracyBadge: minAttempts } } as unknown as Prisma.InputJsonValue,
      },
    }),
  ]);
  settingsCache = null;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** IST calendar day as a DATE value (midnight UTC of that date). */
function istDay(d = new Date()): Date {
  return new Date(`${formatInTimeZone(d, TIME_ZONE, "yyyy-MM-dd")}T00:00:00Z`);
}

function uciParts(uci: string) {
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci.length > 4 ? uci[4] : undefined };
}

/** Replay the first `count` moves of a puzzle from its starting FEN. */
function positionAfter(fen: string, moves: string[], count: number): Chess {
  const chess = new Chess(fen);
  for (let i = 0; i < count; i++) chess.move(uciParts(moves[i]));
  return chess;
}

const num = (d: Prisma.Decimal | number | null | undefined) => (d == null ? 0 : Number(d));

/** Serialise all puzzle writes for one solver so repeated clicks can't double up. */
async function lockSolver(tx: Prisma.TransactionClient, userId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"puzzle:" + userId}))`;
}

/**
 * Solvers are users: students and coaches. Rows also carry the student
 * profile for students, so student-only reports keep working.
 */
export type Solver = { userId: string; studentProfileId: string | null };

export async function solverFor(userId: string): Promise<Solver> {
  const profile = await prisma.studentProfile.findUnique({ where: { userId }, select: { id: true } });
  return { userId, studentProfileId: profile?.id ?? null };
}

// ─── Serving puzzles ─────────────────────────────────────────────────────────

export type PuzzleView = {
  attemptId: string;
  fen: string;
  /** Moves already shown on the board: the opponent's setup move plus any solved part. */
  playedMoves: string[];
  playerColor: "white" | "black";
  level: LevelKey;
  levelLabel: string;
  rating: number;
  movesPlayed: number;
  totalPlayerMoves: number;
};

function toView(
  attempt: { id: string; level: string; puzzleRating: number; movesPlayed: number },
  puzzle: { fen: string; moves: string },
  levels: PuzzleLevel[],
): PuzzleView {
  const moves = puzzle.moves.split(" ");
  // After the opponent's setup move, the side to move is the solver.
  const afterSetup = positionAfter(puzzle.fen, moves, 1);
  const level = levels.find((l) => l.key === attempt.level);
  return {
    attemptId: attempt.id,
    fen: puzzle.fen,
    playedMoves: moves.slice(0, 1 + 2 * attempt.movesPlayed),
    playerColor: afterSetup.turn() === "w" ? "white" : "black",
    level: attempt.level as LevelKey,
    levelLabel: level?.label ?? attempt.level,
    rating: attempt.puzzleRating,
    movesPlayed: attempt.movesPlayed,
    totalPlayerMoves: Math.floor(moves.length / 2),
  };
}

/** The solver's unfinished puzzle, if any (so a refresh resumes it). */
export async function getActivePuzzle(userId: string): Promise<PuzzleView | null> {
  const settings = await getPuzzleSettings();
  const attempt = await prisma.puzzleAttempt.findFirst({
    where: { userId, status: "IN_PROGRESS" },
    orderBy: { startedAt: "desc" },
    include: { puzzle: { select: { fen: true, moves: true } } },
  });
  return attempt ? toView(attempt, attempt.puzzle, settings.levels) : null;
}

/**
 * Give the student a puzzle at the chosen level. The server picks the puzzle,
 * its rating and its class. Asking again for the same level while a puzzle is
 * unfinished returns that same puzzle (idempotent).
 */
export async function startPuzzle(solver: Solver, levelKey: string): Promise<PuzzleView> {
  const { userId } = solver;
  const settings = await getPuzzleSettings();
  if (!settings.systemEnabled) throw new Error("Puzzles are paused right now. Please check back soon.");
  if (!LEVEL_KEYS.includes(levelKey as LevelKey)) throw new Error("Unknown level.");
  const level = settings.levels.find((l) => l.key === levelKey)!;
  if (!level.enabled) throw new Error(`${level.label} puzzles are not available right now.`);

  return prisma.$transaction(async (tx) => {
    await lockSolver(tx, userId);

    const open = await tx.puzzleAttempt.findMany({
      where: { userId, status: "IN_PROGRESS" },
      include: { puzzle: { select: { fen: true, moves: true } } },
    });
    const same = open.find((a) => a.level === levelKey);
    if (same) return toView(same, same.puzzle, settings.levels);

    // Switching level: an untouched puzzle is simply dropped; one the student
    // already started counts as an incorrect attempt.
    for (const a of open) {
      if (a.movesPlayed === 0) {
        await tx.puzzleAttempt.delete({ where: { id: a.id } });
      } else {
        await tx.puzzleAttempt.update({ where: { id: a.id }, data: { status: "FAILED", finishedAt: new Date() } });
        await bumpDaily(tx, solver, { attempts: 1, incorrect: 1 });
      }
    }

    // Prefer puzzles the student has never seen; then ones they failed before.
    let rows = await tx.$queryRaw<{ id: string }[]>`
      SELECT p.id FROM puzzles p
      WHERE p."isActive" AND p.rating BETWEEN ${level.minRating} AND ${level.maxRating}
        AND NOT EXISTS (SELECT 1 FROM puzzle_attempts a WHERE a."puzzleId" = p.id AND a."userId" = ${userId})
      ORDER BY random() LIMIT 1`;
    if (rows.length === 0) {
      rows = await tx.$queryRaw<{ id: string }[]>`
        SELECT p.id FROM puzzles p
        WHERE p."isActive" AND p.rating BETWEEN ${level.minRating} AND ${level.maxRating}
          AND NOT EXISTS (SELECT 1 FROM puzzle_scores s WHERE s."puzzleId" = p.id AND s."userId" = ${userId})
        ORDER BY random() LIMIT 1`;
    }
    if (rows.length === 0) throw new Error(`You've solved every ${level.label} puzzle we have. Try another level!`);

    const puzzle = await tx.puzzle.findUniqueOrThrow({ where: { id: rows[0].id } });
    const attempt = await tx.puzzleAttempt.create({
      data: {
        userId,
        studentProfileId: solver.studentProfileId,
        puzzleId: puzzle.id,
        level: level.key,
        puzzleRating: puzzle.rating,
        complexity: puzzle.complexityOverride ?? puzzle.autoComplexity,
      },
    });
    return toView(attempt, puzzle, settings.levels);
  });
}

async function bumpDaily(
  tx: Prisma.TransactionClient,
  solver: Solver,
  inc: { attempts?: number; correct?: number; incorrect?: number; points?: number },
) {
  const day = istDay();
  await tx.puzzleDailyActivity.upsert({
    where: { userId_day: { userId: solver.userId, day } },
    create: {
      userId: solver.userId,
      studentProfileId: solver.studentProfileId,
      day,
      attempts: inc.attempts ?? 0,
      correct: inc.correct ?? 0,
      incorrect: inc.incorrect ?? 0,
      points: new Prisma.Decimal(inc.points ?? 0),
    },
    update: {
      attempts: { increment: inc.attempts ?? 0 },
      correct: { increment: inc.correct ?? 0 },
      incorrect: { increment: inc.incorrect ?? 0 },
      points: { increment: new Prisma.Decimal(inc.points ?? 0) },
    },
  });
}

// ─── Puzzles solved in the live classroom ────────────────────────────────────

/**
 * Puzzle Run / Royale in the live classroom use the same puzzle bank, so a
 * finished classroom puzzle is recorded exactly like one on the Puzzles page:
 * an attempt (counts for accuracy and streaks) and, for the first solve of
 * that puzzle, its level points. Call inside the classroom transaction.
 */
export async function recordClassroomPuzzle(
  tx: Prisma.TransactionClient,
  settings: PuzzleSettingsData,
  /** A student (by profile) or a coach (by user id, no profile). */
  input: { studentProfileId: string | null; userId?: string; puzzleId: string; levelKey: string; solved: boolean; movesPlayed: number; wrongMove?: string | null },
) {
  if (!settings.systemEnabled) return;
  const { studentProfileId, puzzleId } = input;
  const ownerId = studentProfileId
    ? (await tx.studentProfile.findUnique({ where: { id: studentProfileId }, select: { userId: true } }))?.userId
    : input.userId;
  if (!ownerId) return;
  const solver: Solver = { userId: ownerId, studentProfileId };
  const { userId } = solver;
  await lockSolver(tx, userId);
  const puzzle = await tx.puzzle.findUnique({
    where: { id: puzzleId },
    select: { rating: true, complexityOverride: true, autoComplexity: true },
  });
  if (!puzzle) return;
  const complexity = puzzle.complexityOverride ?? puzzle.autoComplexity;
  const level = settings.levels.find((l) => l.key === input.levelKey);
  const now = new Date();
  if (!input.solved) {
    await tx.puzzleAttempt.create({
      data: {
        userId, studentProfileId, puzzleId, level: input.levelKey, puzzleRating: puzzle.rating, complexity,
        status: "FAILED", movesPlayed: input.movesPlayed, wrongMove: input.wrongMove ?? null, startedAt: now, finishedAt: now,
      },
    });
    await bumpDaily(tx, solver, { attempts: 1, incorrect: 1 });
    return;
  }
  const base = level?.basePoints ?? 0;
  const mult = settings.multipliers[complexity] ?? 1;
  const points = computePoints(base, mult);
  const already = await tx.puzzleScore.findUnique({
    where: { userId_puzzleId: { userId, puzzleId } },
    select: { id: true },
  });
  const earned = already ? 0 : points;
  const attempt = await tx.puzzleAttempt.create({
    data: {
      userId, studentProfileId, puzzleId, level: input.levelKey, puzzleRating: puzzle.rating, complexity,
      status: "SOLVED", movesPlayed: input.movesPlayed, points: new Prisma.Decimal(earned), startedAt: now, finishedAt: now,
    },
  });
  if (!already) {
    await tx.puzzleScore.create({
      data: {
        userId, studentProfileId, puzzleId, attemptId: attempt.id, level: input.levelKey, complexity,
        basePoints: new Prisma.Decimal(base), multiplier: new Prisma.Decimal(mult), points: new Prisma.Decimal(points), solvedAt: now,
      },
    });
  }
  await bumpDaily(tx, solver, { attempts: 1, correct: 1, points: earned });
}

// ─── Moves (server-side validation and scoring) ─────────────────────────────

export type MoveResult =
  | { result: "correct"; reply: string; movesPlayed: number }
  | { result: "solved"; points: number; firstSolve: boolean; summary: FinishedSummary }
  | { result: "wrong"; summary: FinishedSummary }
  /** The puzzle was already finished elsewhere (another tab, or the level was changed). */
  | { result: "closed"; summary: FinishedSummary | null };

export type FinishedSummary = {
  puzzleId: string;
  rating: number;
  themes: string[];
  complexity: PuzzleComplexity;
  /** Full line from the puzzle's start position (setup move first). Only sent once the puzzle is over. */
  line: string[];
  /** For a wrong answer: index in `line` of the best move, and the move the student played instead. */
  wrongIndex?: number;
  wrongMove?: string;
};

/**
 * Check one of the student's moves. `ply` is the index of the student's move
 * (0 = their first move). Re-sending a move that was already processed gives
 * the same answer and changes nothing.
 */
export async function submitPuzzleMove(
  userId: string,
  attemptId: string,
  ply: number,
  uci: string,
): Promise<MoveResult> {
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(uci)) throw new Error("Invalid move.");
  const settings = await getPuzzleSettings();

  return prisma.$transaction(async (tx) => {
    await lockSolver(tx, userId);
    const attempt = await tx.puzzleAttempt.findUnique({ where: { id: attemptId }, include: { puzzle: true } });
    // An untouched puzzle is removed when the solver switches level (maybe in another tab).
    if (!attempt) return { result: "closed", summary: null };
    if (attempt.userId !== userId) throw new Error("Puzzle not found.");
    const solver: Solver = { userId, studentProfileId: attempt.studentProfileId };

    const moves = attempt.puzzle.moves.split(" ");
    const summary: FinishedSummary = {
      puzzleId: attempt.puzzleId,
      rating: attempt.puzzleRating,
      themes: attempt.puzzle.themes,
      complexity: attempt.complexity,
      line: moves,
    };
    const failedSummary = (): FinishedSummary => ({
      ...summary,
      wrongIndex: 1 + 2 * attempt.movesPlayed,
      wrongMove: attempt.wrongMove ?? undefined,
    });

    // A finished puzzle. If this is a repeat of the very request that
    // finished it, answer the same way; otherwise the puzzle was closed
    // elsewhere (another tab, or a level change) — never call it "wrong".
    if (attempt.status === "SOLVED") {
      if (ply === attempt.movesPlayed - 1) {
        return { result: "solved", points: num(attempt.points), firstSolve: num(attempt.points) > 0, summary };
      }
      return { result: "closed", summary };
    }
    if (attempt.status === "FAILED") {
      if (ply === attempt.movesPlayed && attempt.wrongMove === uci) return { result: "wrong", summary: failedSummary() };
      return { result: "closed", summary: failedSummary() };
    }
    if (ply < attempt.movesPlayed) {
      return { result: "correct", reply: moves[2 + 2 * ply], movesPlayed: attempt.movesPlayed };
    }
    if (ply !== attempt.movesPlayed) throw new Error("The board is out of step. Please reload the puzzle.");

    const idx = 1 + 2 * ply; // index of the expected move in `moves`
    const chess = positionAfter(attempt.puzzle.fen, moves, idx);
    let played;
    try {
      played = chess.move(uciParts(uci));
    } catch {
      throw new Error("That move isn't legal here.");
    }
    // Lichess rule: any move that delivers checkmate solves the puzzle.
    const correct = uci === moves[idx] || chess.isCheckmate();
    const lastMove = idx >= moves.length - 1 || chess.isCheckmate();

    if (!correct) {
      await tx.puzzleAttempt.update({
        where: { id: attempt.id },
        data: { status: "FAILED", wrongMove: played.lan, finishedAt: new Date() },
      });
      await bumpDaily(tx, solver, { attempts: 1, incorrect: 1 });
      return { result: "wrong", summary: { ...summary, wrongIndex: idx, wrongMove: played.lan } };
    }

    if (!lastMove) {
      await tx.puzzleAttempt.update({ where: { id: attempt.id }, data: { movesPlayed: ply + 1 } });
      return { result: "correct", reply: moves[idx + 1], movesPlayed: ply + 1 };
    }

    // Solved. Points only for the first correct solve of this puzzle, and none
    // for a puzzle that was missed before (it may be practised again).
    const level = settings.levels.find((l) => l.key === attempt.level);
    const base = level?.basePoints ?? 0;
    const mult = settings.multipliers[attempt.complexity] ?? 1;
    const points = computePoints(base, mult);
    const already =
      (await tx.puzzleScore.findUnique({
        where: { userId_puzzleId: { userId, puzzleId: attempt.puzzleId } },
        select: { id: true },
      })) ??
      (await tx.puzzleAttempt.findFirst({
        where: { userId, puzzleId: attempt.puzzleId, status: "FAILED" },
        select: { id: true },
      }));
    const now = new Date();
    if (!already) {
      await tx.puzzleScore.create({
        data: {
          userId,
          studentProfileId: attempt.studentProfileId,
          puzzleId: attempt.puzzleId,
          attemptId: attempt.id,
          level: attempt.level,
          complexity: attempt.complexity,
          basePoints: new Prisma.Decimal(base),
          multiplier: new Prisma.Decimal(mult),
          points: new Prisma.Decimal(points),
          solvedAt: now,
        },
      });
    }
    const earned = already ? 0 : points;
    await tx.puzzleAttempt.update({
      where: { id: attempt.id },
      data: { status: "SOLVED", movesPlayed: ply + 1, points: new Prisma.Decimal(earned), finishedAt: now },
    });
    await bumpDaily(tx, solver, { attempts: 1, correct: 1, points: earned });
    // If the solver found a different checkmate, review their own final move.
    const line = uci === moves[idx] ? moves : [...moves.slice(0, idx), uci];
    return { result: "solved", points: earned, firstSolve: !already, summary: { ...summary, line } };
  });
}

// ─── Periods ─────────────────────────────────────────────────────────────────

export type Period = "WEEKLY" | "MONTHLY" | "OVERALL";

/** Start (and optional end) of a period in IST. */
export function periodRange(period: Period, monthKey?: string): { from: Date | null; to: Date | null } {
  const now = new Date();
  if (period === "OVERALL") return { from: null, to: null };
  if (period === "MONTHLY") {
    const key = monthKey ?? formatInTimeZone(now, TIME_ZONE, "yyyy-MM");
    const [y, m] = key.split("-").map(Number);
    const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
    return {
      from: fromZonedTime(`${key}-01T00:00:00`, TIME_ZONE),
      to: monthKey ? fromZonedTime(`${next}-01T00:00:00`, TIME_ZONE) : null,
    };
  }
  // Week starts on Monday (IST).
  const isoDow = Number(formatInTimeZone(now, TIME_ZONE, "i")); // 1 = Mon … 7 = Sun
  const today = formatInTimeZone(now, TIME_ZONE, "yyyy-MM-dd");
  const start = new Date(`${today}T00:00:00Z`);
  start.setUTCDate(start.getUTCDate() - (isoDow - 1));
  return { from: fromZonedTime(`${start.toISOString().slice(0, 10)}T00:00:00`, TIME_ZONE), to: null };
}

function rangeWhere(field: string, r: { from: Date | null; to: Date | null }) {
  if (!r.from && !r.to) return {};
  return { [field]: { ...(r.from ? { gte: r.from } : {}), ...(r.to ? { lt: r.to } : {}) } };
}

// ─── Per-solver aggregates ───────────────────────────────────────────────────

export type SolverRole = "STUDENT" | "COACH";

export type StudentRow = {
  /** Every solver is a user; students also have a student profile. */
  userId: string;
  studentProfileId: string | null;
  role: SolverRole;
  name: string;
  photoUrl: string | null;
  points: number;
  uniqueSolves: number;
  attempts: number;
  correct: number;
  incorrect: number;
  accuracy: number; // 0–100
  activeDays: number;
};

/**
 * Totals per solver for a date range (points include admin corrections).
 * Students only unless `includeCoaches` (the puzzle leaderboard shows both;
 * student reports and analytics stay student-only).
 */
export async function studentTotals(
  r: { from: Date | null; to: Date | null },
  userIds?: string[],
  opts: { includeCoaches?: boolean } = {},
): Promise<StudentRow[]> {
  const only = userIds ? { userId: { in: userIds } } : {};
  // Classroom answers are stored per student profile.
  const onlyProfiles = userIds
    ? { studentProfileId: { in: (await prisma.studentProfile.findMany({ where: { userId: { in: userIds } }, select: { id: true } })).map((p) => p.id) } }
    : {};
  const [scores, attempts, adjustments, days, classLive] = await Promise.all([
    prisma.puzzleScore.groupBy({
      by: ["userId"],
      where: { ...only, ...rangeWhere("solvedAt", r) },
      _sum: { points: true },
      _count: { _all: true },
    }),
    prisma.puzzleAttempt.groupBy({
      by: ["userId", "status"],
      where: { ...only, status: { not: "IN_PROGRESS" }, ...rangeWhere("finishedAt", r) },
      _count: { _all: true },
    }),
    prisma.puzzleScoreAdjustment.groupBy({
      by: ["userId"],
      where: { ...only, ...rangeWhere("createdAt", r) },
      _sum: { points: true },
    }),
    prisma.puzzleDailyActivity.groupBy({
      by: ["userId"],
      where: { ...only, attempts: { gt: 0 }, ...rangeWhere("day", { from: r.from ? istDay(r.from) : null, to: r.to ? istDay(r.to) : null }) },
      _count: { _all: true },
    }),
    // Practice puzzles answered on the live classroom board (coach-made
    // positions) count too, with the points the student earned in class.
    prisma.liveAnswer.groupBy({
      by: ["studentProfileId", "correct"],
      where: { ...onlyProfiles, ...rangeWhere("submittedAt", r) },
      _sum: { points: true, attempts: true },
      _count: { _all: true },
    }),
  ]);

  const map = new Map<string, StudentRow>();
  const row = (userId: string) => {
    let x = map.get(userId);
    if (!x) {
      x = { userId, studentProfileId: null, role: "STUDENT", name: "", photoUrl: null, points: 0, uniqueSolves: 0, attempts: 0, correct: 0, incorrect: 0, accuracy: 0, activeDays: 0 };
      map.set(userId, x);
    }
    return x;
  };
  for (const s of scores) {
    const x = row(s.userId);
    x.points += num(s._sum.points);
    x.uniqueSolves = s._count._all;
  }
  for (const a of attempts) {
    const x = row(a.userId);
    x.attempts += a._count._all;
    if (a.status === "SOLVED") x.correct += a._count._all;
    else x.incorrect += a._count._all;
  }
  for (const a of adjustments) row(a.userId).points += num(a._sum.points);
  for (const d of days) row(d.userId).activeDays = d._count._all;

  const liveProfiles = [...new Set(classLive.map((l) => l.studentProfileId))];
  const profileUser = new Map(
    (liveProfiles.length
      ? await prisma.studentProfile.findMany({ where: { id: { in: liveProfiles } }, select: { id: true, userId: true } })
      : []
    ).map((p) => [p.id, p.userId]),
  );
  for (const l of classLive) {
    const tries = l._sum.attempts ?? 0;
    const points = l._sum.points ?? 0;
    const uid = profileUser.get(l.studentProfileId);
    if (!uid || (tries === 0 && points === 0)) continue;
    const x = row(uid);
    x.points += points;
    x.attempts += tries;
    if (l.correct) {
      x.correct += l._count._all;
      x.incorrect += Math.max(0, tries - l._count._all);
      x.uniqueSolves += l._count._all;
    } else {
      x.incorrect += tries;
    }
  }

  const ids = [...map.keys()];
  if (ids.length) {
    const users = await prisma.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true, role: true, profilePictureUrl: true, studentProfile: { select: { id: true } } },
    });
    for (const u of users) {
      const x = map.get(u.id)!;
      x.name = u.name;
      x.photoUrl = u.profilePictureUrl;
      x.studentProfileId = u.studentProfile?.id ?? null;
      x.role = u.role === "STUDENT" ? "STUDENT" : "COACH";
    }
  }
  for (const x of map.values()) {
    x.points = Math.round(x.points * 10000) / 10000;
    x.accuracy = x.attempts ? Math.round((x.correct / x.attempts) * 1000) / 10 : 0;
  }
  return [...map.values()].filter((x) => x.name && (opts.includeCoaches || x.role === "STUDENT"));
}

/** Ranked by points, then unique correct solves, then accuracy (brief §5). */
export function rankRows(rows: StudentRow[]) {
  return [...rows]
    .filter((r) => r.attempts > 0 || r.points !== 0)
    .sort((a, b) => b.points - a.points || b.uniqueSolves - a.uniqueSolves || b.accuracy - a.accuracy || a.name.localeCompare(b.name))
    .map((r, i) => ({ ...r, rank: i + 1 }));
}

export type RankedRow = ReturnType<typeof rankRows>[number];

/** The puzzle leaderboard is open to everyone: students and coaches. Prizes too. */
export async function getLeaderboard(period: Period, monthKey?: string) {
  const settings = await getPuzzleSettings();
  const rows = rankRows(await studentTotals(periodRange(period, monthKey), undefined, { includeCoaches: true }));
  const minAttempts = settings.minAttemptsForAccuracyBadge;
  const pick = (score: (r: RankedRow) => number, eligible: (r: RankedRow) => boolean = () => true) => {
    const best = rows.filter(eligible).sort((a, b) => score(b) - score(a))[0];
    return best && score(best) > 0 ? { name: best.name, photoUrl: best.photoUrl, value: score(best) } : null;
  };
  return {
    rows,
    badges: {
      mostActive: pick((r) => r.uniqueSolves),
      highestAccuracy: pick((r) => r.accuracy, (r) => r.attempts >= minAttempts),
      consistentSolver: pick((r) => r.activeDays),
    },
    minAttemptsForAccuracyBadge: minAttempts,
    leaderboardEnabled: settings.leaderboardEnabled,
  };
}

// ─── Solver stats ────────────────────────────────────────────────────────────

export async function getStudentStats(userId: string) {
  const settings = await getPuzzleSettings();
  const [overall] = await studentTotals({ from: null, to: null }, [userId], { includeCoaches: true });
  const byLevel = await prisma.puzzleAttempt.groupBy({
    by: ["level", "status"],
    where: { userId, status: { not: "IN_PROGRESS" } },
    _count: { _all: true },
    _sum: { points: true },
  });
  const levels = settings.levels.map((l) => {
    const rows = byLevel.filter((b) => b.level === l.key);
    const attempts = rows.reduce((s, r) => s + r._count._all, 0);
    const correct = rows.filter((r) => r.status === "SOLVED").reduce((s, r) => s + r._count._all, 0);
    return {
      key: l.key,
      label: l.label,
      attempts,
      correct,
      incorrect: attempts - correct,
      accuracy: attempts ? Math.round((correct / attempts) * 1000) / 10 : 0,
      points: Math.round(rows.reduce((s, r) => s + num(r._sum.points), 0) * 10) / 10,
    };
  });

  const since = new Date(Date.now() - 29 * 86400000);
  const daily = await prisma.puzzleDailyActivity.findMany({
    where: { userId, day: { gte: istDay(since) } },
    orderBy: { day: "asc" },
  });
  const dailyMap = new Map(daily.map((d) => [d.day.toISOString().slice(0, 10), d]));
  const last30 = Array.from({ length: 30 }, (_, i) => {
    const key = istDay(new Date(since.getTime() + i * 86400000)).toISOString().slice(0, 10);
    const d = dailyMap.get(key);
    return { day: key, attempts: d?.attempts ?? 0, correct: d?.correct ?? 0, points: num(d?.points) };
  });

  const monthly = await prisma.$queryRaw<{ month: string; attempts: bigint; correct: bigint; points: Prisma.Decimal | null }[]>`
    SELECT to_char(day, 'YYYY-MM') AS month, SUM(attempts) AS attempts, SUM(correct) AS correct, SUM(points) AS points
    FROM puzzle_daily_activity WHERE "userId" = ${userId}
    GROUP BY 1 ORDER BY 1 DESC LIMIT 6`;

  const history = await prisma.puzzleAttempt.findMany({
    where: { userId, status: { not: "IN_PROGRESS" } },
    orderBy: { finishedAt: "desc" },
    take: 25,
    select: { id: true, puzzleId: true, level: true, puzzleRating: true, complexity: true, status: true, points: true, finishedAt: true, puzzle: { select: { themes: true } } },
  });

  return {
    totals: overall ?? { points: 0, uniqueSolves: 0, attempts: 0, correct: 0, incorrect: 0, accuracy: 0, activeDays: 0 },
    levels,
    last30,
    monthly: monthly.reverse().map((m) => ({ month: m.month, attempts: Number(m.attempts), correct: Number(m.correct), points: num(m.points) })),
    history: history.map((h) => ({
      id: h.id,
      puzzleId: h.puzzleId,
      level: settings.levels.find((l) => l.key === h.level)?.label ?? h.level,
      rating: h.puzzleRating,
      complexity: h.complexity,
      solved: h.status === "SOLVED",
      points: num(h.points),
      finishedAt: h.finishedAt?.toISOString() ?? null,
      themes: h.puzzle.themes,
    })),
  };
}
