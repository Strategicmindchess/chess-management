/**
 * Leaderboard Calculation Worker — Worker 2
 *
 * Responsibilities:
 *  1. Read ChessActivitySnapshot from DB for the given period
 *  2. Read manual scores: CoachFeedback, LeaderboardAttendance, AssignmentScore, TournamentScore
 *  3. Calculate score for each student using the 1000-pt point system
 *  4. Save/update LeaderboardEntry in DB
 *  5. Assign ranks (ordered by totalScore DESC)
 *  6. Invalidate Redis cache so UI reads fresh data
 *
 * Completely separate from chess-fetch.worker.ts.
 * Triggered by: cron, webhook, admin action.
 */

import { Worker, type Job } from 'bullmq';
import { connection } from '@/workers/queue';
import { QUEUE_NAMES, POINTS, REDIS_KEYS, LEADERBOARD_CONFIG } from '@/lib/leaderboard-config';
import { prisma } from '@/lib/prisma';
import { redis, redisDel } from '@/lib/redis';
import type { LeaderboardCalcJobData } from './leaderboard.queues';
import { logger } from '@/lib/logger';
import { getCurrentPeriod } from '@/lib/leaderboard-period';
import { puzzleTotals } from '@/lib/puzzle-counts';
import { smcPuzzleCounts } from '@/lib/puzzles/leaderboard-counts';
import { smcStreaks, streakPoints, usesSmcStreak } from '@/lib/streak';

// ──────────────────────────────────────────────────────────────────────────────
// Score calculation (pure functions)
// ──────────────────────────────────────────────────────────────────────────────

function calcRapidClassicalPoints(rapidGames: number, classicalGames: number): number {
  const total = Math.min(rapidGames + classicalGames, POINTS.RAPID_CLASSICAL_MAX_GAMES);
  return Math.min(total * POINTS.RAPID_CLASSICAL_PER_GAME, POINTS.RAPID_CLASSICAL_MAX_POINTS);
}

function calcBlitzPoints(blitzGames: number): number {
  return Math.min(blitzGames, POINTS.BLITZ_MAX_GAMES) * POINTS.BLITZ_PER_GAME;
}

function calcPuzzlePoints(puzzleSolved: number): number {
  const counted = Math.min(puzzleSolved, POINTS.PUZZLE_MAX_SOLVES);
  // Match Prisma Int schema by flooring the result (avoid Prisma float validation error)
  return Math.floor(counted * POINTS.PUZZLE_PER_SOLVE);
}

function calcWinRateBonus(
  rapidGames: number, rapidWins: number,
  blitzGames: number, blitzWins: number
): number {
  const totalGames = rapidGames + blitzGames;
  if (totalGames < 10) return 0; // need at least 10 games
  const winRate = (rapidWins + blitzWins) / totalGames;
  // >= 50% gets bonus, < 50% gets penalty (50% exactly should be rewarded)
  return winRate >= 0.5 ? POINTS.WIN_RATE_BONUS_HIGH : POINTS.WIN_RATE_PENALTY_LOW;
}

function calcPuzzleAccuracyBonus(puzzleAttempts: number, puzzleSolved: number): number {
  if (puzzleAttempts === 0) return 0;
  const rate = puzzleSolved / puzzleAttempts;
  return rate > 0.7 ? POINTS.PUZZLE_ACCURACY_BONUS_HIGH : POINTS.PUZZLE_ACCURACY_PENALTY_LOW;
}

function calcRatingBonus(rapidRatingStart: number | null, rapidRatingEnd: number | null): number {
  if (!rapidRatingStart || !rapidRatingEnd) return 0;
  const gain = rapidRatingEnd - rapidRatingStart;
  if (gain <= 0) return 0;
  const bonus = Math.floor(gain / 50) * POINTS.RATING_BONUS_PER_50;
  return Math.min(bonus, POINTS.RATING_BONUS_MAX);
}

function calcBulletPenalty(bulletGames: number, ultraBulletGames: number): number {
  return (bulletGames + ultraBulletGames) > POINTS.BULLET_THRESHOLD ? POINTS.BULLET_PENALTY : 0;
}

// ──────────────────────────────────────────────────────────────────────────────
// Main job processor
// ──────────────────────────────────────────────────────────────────────────────

export async function processLeaderboardCalc(job: Job<LeaderboardCalcJobData>) {
  const periodType = job.data?.periodType || 'MONTHLY';
  const studentProfileId = job.data?.studentProfileId;
  let periodStart: Date;
  let periodEnd: Date;

  if (job.data?.periodStart && job.data?.periodEnd) {
    periodStart = new Date(job.data.periodStart);
    periodEnd = new Date(job.data.periodEnd);
  } else {
    const current = getCurrentPeriod(periodType);
    periodStart = current.periodStart;
    periodEnd = current.periodEnd;
  }
  const periodStartStr = periodStart.toISOString();
  await job.log(`Started Leaderboard Calculation (Period: ${periodType})`);

  console.log(`[LeaderboardCalcWorker] Calculating ${periodType} leaderboard for period ${periodStartStr}`);

  // ── Log start ──────────────────────────────────────────────────────────────
  await prisma.leaderboardCalculationLog.upsert({
    where: { periodType_periodStart: { periodType, periodStart } },
    create: {
      periodType,
      periodStart,
      totalStudents: 0,
      calculatedCount: 0,
      disqualifiedCount: 0,
    },
    update: { startedAt: new Date() },
  });

  // ── Fetch all active students ──────────────────────────────────────────────
  const allActiveStudents = await prisma.studentProfile.findMany({
    where: {
      user: { isActive: true, role: 'STUDENT' },
    },
    include: { user: { select: { id: true, name: true } } },
  });

  // ── Fetch snapshots (students with chess accounts & data) ──────────────────
  const snapshotWhere: any = {
    periodType,
    periodStart,
  };

  const snapshots = await prisma.chessActivitySnapshot.findMany({
    where: snapshotWhere,
    include: { student: { include: { user: true } } },
  });
  const snapshotMap = new Map(snapshots.map((s) => [s.studentProfileId, s]));
  await job.log(`Found ${snapshots.length} snapshots to process.`);

  await job.updateProgress(10);

  // ── Fetch manual scores for ALL active students ───────────────────────────
  const studentIds = allActiveStudents.map((s) => s.id);

  const [feedbacks, attendances, assignments, tournaments, smcPuzzles, puzzleStreaks] = await Promise.all([
    prisma.coachFeedback.findMany({
      where: { periodType, periodStart, studentProfileId: { in: studentIds } },
    }),
    prisma.leaderboardAttendance.findMany({
      where: { periodType, periodStart, studentProfileId: { in: studentIds } },
    }),
    prisma.assignmentScore.findMany({
      where: { periodType, periodStart, studentProfileId: { in: studentIds } },
    }),
    prisma.tournamentScore.findMany({
      where: { periodType, periodStart, studentProfileId: { in: studentIds } },
    }),
    smcPuzzleCounts(studentIds, periodStart, periodEnd),
    smcStreaks(studentIds, periodEnd),
  ]);

  // Index manual scores by studentProfileId
  const feedbackMap = new Map(feedbacks.map((f) => [
    f.studentProfileId,
    Math.min(f.engagement + f.behaviour + f.conceptAdoption + f.joiningOnTime + f.cameraOn, POINTS.COACH_FEEDBACK_MAX),
  ]));
  const attendanceMap = new Map(attendances.map((a) => [
    a.studentProfileId,
    a.attendancePercent >= 75 ? POINTS.ATTENDANCE_MAX : 0,
  ]));
  const assignmentMap = new Map(assignments.map((a) => [
    a.studentProfileId,
    Math.min(a.score, POINTS.ASSIGNMENT_MAX),
  ]));
  // Sum tournament scores per student (could be multiple entries per period)
  const tournamentMap = new Map<string, number>();
  for (const t of tournaments) {
    tournamentMap.set(
      t.studentProfileId,
      Math.min((tournamentMap.get(t.studentProfileId) ?? 0) + t.score, POINTS.TOURNAMENT_MAX)
    );
  }

  await job.updateProgress(30);

  // ── Calculate scores ───────────────────────────────────────────────────────
  const entries: Array<{
    studentProfileId: string;
    snapshotId: string;
    rapidClassicalPoints: number;
    blitzPoints: number;
    puzzlePoints: number;
    winRateBonus: number;
    puzzleAccuracyBonus: number;
    ratingBonus: number;
    consistencyBonus: number;
    coachFeedback: number;
    attendance: number;
    assignment: number;
    tournament: number;
    bulletPenalty: number;
    totalScore: number;
  }> = [];

  // Pre-fetch all chess stats in one query for efficiency
  const allChessStats = await prisma.studentChessStats.findMany({
    where: { studentProfileId: { in: studentIds } },
    select: { studentProfileId: true, ccStreak: true, liStreak: true },
  });
  const chessStatsMap = new Map(allChessStats.map((s) => [s.studentProfileId, s]));

  // Most puzzles solved in this period (Lichess + SMC website), for the award
  let topPuzzleSolver: { studentProfileId: string; solved: number } | null = null;

  let processedCount = 0;
  for (const student of allActiveStudents) {
    const sid = student.id;
    let snap: any = snapshotMap.get(sid) ?? null;

    if (!snap) {
      snap = await prisma.chessActivitySnapshot.upsert({
        where: {
          studentProfileId_periodType_periodStart: {
            studentProfileId: sid,
            periodType,
            periodStart,
          },
        },
        create: {
          studentProfileId: sid,
          periodType,
          periodStart,
          periodEnd,
          rapidGames: 0,
          blitzGames: 0,
          classicalGames: 0,
          bulletGames: 0,
          ultraBulletGames: 0,
          rapidWins: 0,
          blitzWins: 0,
          classicalWins: 0,
          puzzleAttempts: 0,
          puzzleSolved: 0,
          streakDays: 0,
        },
        update: {},
      });
    }

    // Keep the student's SMC website puzzles (and daily puzzle streak) next to the Lichess ones.
    const smc = smcPuzzles.get(sid) ?? { solved: 0, attempts: 0 };
    const puzzleStreak = puzzleStreaks.get(sid) ?? 0;
    if (snap.smcPuzzleSolved !== smc.solved || snap.smcPuzzleAttempts !== smc.attempts || snap.smcStreakDays !== puzzleStreak) {
      const counts = { smcPuzzleSolved: smc.solved, smcPuzzleAttempts: smc.attempts, smcStreakDays: puzzleStreak };
      await prisma.chessActivitySnapshot.update({ where: { id: snap.id }, data: counts });
      snap = { ...snap, ...counts };
    }
    const puzzles = puzzleTotals(snap);
    if (puzzles.solved > (topPuzzleSolver?.solved ?? 0)) topPuzzleSolver = { studentProfileId: sid, solved: puzzles.solved };

    // Chess scores: 0 if no snapshot
    const rapidClassicalPoints = snap ? calcRapidClassicalPoints(snap.rapidGames, snap.classicalGames) : 0;
    const blitzPoints = snap ? calcBlitzPoints(snap.blitzGames) : 0;
    const puzzlePoints = calcPuzzlePoints(puzzles.solved);
    const winRateBonus = snap ? calcWinRateBonus(snap.rapidGames, snap.rapidWins, snap.blitzGames, snap.blitzWins) : 0;
    const puzzleAccuracyBonus = calcPuzzleAccuracyBonus(puzzles.attempts, puzzles.solved);
    const ratingBonus = snap ? calcRatingBonus(snap.rapidRatingStart, snap.rapidRatingEnd) : 0;

    // Streak: days in a row with 5 puzzles solved on the SMC website (before
    // January 2027: the longer of the Chess.com and Lichess streaks)
    const chessStats = chessStatsMap.get(sid);
    const liveStreak = Math.max(chessStats?.ccStreak ?? 0, chessStats?.liStreak ?? 0);
    const consistencyBonus = streakPoints(usesSmcStreak(periodStart) ? puzzleStreak : liveStreak);

    const bulletPenalty = snap ? calcBulletPenalty(snap.bulletGames, snap.ultraBulletGames) : 0;

    const coachFeedback = feedbackMap.get(sid) ?? 0;
    const attendance = attendanceMap.get(sid) ?? 0;
    const assignment = assignmentMap.get(sid) ?? 0;
    const tournament = tournamentMap.get(sid) ?? 0;

    const raw =
      rapidClassicalPoints + blitzPoints + puzzlePoints +
      winRateBonus + puzzleAccuracyBonus + ratingBonus + consistencyBonus +
      coachFeedback + attendance + assignment + tournament +
      bulletPenalty;

    const totalScore = Math.max(0, Math.min(raw, POINTS.TOTAL_MAX));

    entries.push({
      studentProfileId: sid,
      snapshotId: snap.id,
      rapidClassicalPoints,
      blitzPoints,
      puzzlePoints,
      winRateBonus,
      puzzleAccuracyBonus,
      ratingBonus,
      consistencyBonus,
      coachFeedback,
      attendance,
      assignment,
      tournament,
      bulletPenalty,
      totalScore,
    });
    
    processedCount++;
    if (processedCount % 10 === 0) {
        await job.log(`Calculated ${processedCount} / ${allActiveStudents.length} students...`);
    }
  }


  // ── Sort & assign ranks ───────────────────────────────────────────────────
  entries.sort((a, b) => b.totalScore - a.totalScore);
  
  let currentRank = 1;
  let previousScore = -1;

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    
    // Standard Competition Ranking logic:
    // If the score is different from previous, update the rank to current index + 1
    if (entry.totalScore !== previousScore) {
      currentRank = i + 1;
    }
    previousScore = entry.totalScore;

    await prisma.leaderboardEntry.upsert({
      where: {
        studentProfileId_periodType_periodStart: {
          studentProfileId: entry.studentProfileId,
          periodType,
          periodStart,
        },
      },
      create: {
        studentProfileId: entry.studentProfileId,
        snapshotId: entry.snapshotId,
        periodType,
        periodStart,
        rapidClassicalPoints: entry.rapidClassicalPoints,
        blitzPoints: entry.blitzPoints,
        puzzlePoints: entry.puzzlePoints,
        winRateBonus: entry.winRateBonus,
        puzzleAccuracyBonus: entry.puzzleAccuracyBonus,
        ratingBonus: entry.ratingBonus,
        consistencyBonus: entry.consistencyBonus,
        coachFeedback: entry.coachFeedback,
        attendance: entry.attendance,
        assignment: entry.assignment,
        tournament: entry.tournament,
        bulletPenalty: entry.bulletPenalty,
        totalScore: entry.totalScore,
        rank: currentRank,
        calculatedAt: new Date(),
      },
      update: {
        snapshotId: entry.snapshotId,
        rapidClassicalPoints: entry.rapidClassicalPoints,
        blitzPoints: entry.blitzPoints,
        puzzlePoints: entry.puzzlePoints,
        winRateBonus: entry.winRateBonus,
        puzzleAccuracyBonus: entry.puzzleAccuracyBonus,
        ratingBonus: entry.ratingBonus,
        consistencyBonus: entry.consistencyBonus,
        coachFeedback: entry.coachFeedback,
        attendance: entry.attendance,
        assignment: entry.assignment,
        tournament: entry.tournament,
        bulletPenalty: entry.bulletPenalty,
        totalScore: entry.totalScore,
        rank: currentRank,
        calculatedAt: new Date(),
      },
    });
  }
  await job.log(`Database updated successfully.`);

  // ── Clean up obsolete entries ──────────────────────────────────────────────
  // Full recalculation: delete any student not in the newly calculated entries
  await prisma.leaderboardEntry.deleteMany({
    where: {
      periodType,
      periodStart,
      studentProfileId: { notIn: entries.map((e) => e.studentProfileId) },
    },
  });

  await job.updateProgress(80);

  // ── Detect Puzzle Solver Award ─────────────────────────────────────────────
  if (topPuzzleSolver) {
    await prisma.puzzleSolverAward.upsert({
      where: { periodType_periodStart: { periodType, periodStart } },
      create: {
        studentProfileId: topPuzzleSolver.studentProfileId,
        periodType,
        periodStart,
        totalPuzzlesSolved: topPuzzleSolver.solved,
        awardAmount: 100,
      },
      update: {
        studentProfileId: topPuzzleSolver.studentProfileId,
        totalPuzzlesSolved: topPuzzleSolver.solved,
      },
    });
  }

  await job.updateProgress(90);

  // ── Invalidate Redis cache ─────────────────────────────────────────────────
  await job.log(`Clearing Redis cache for leaderboard...`);
  const cacheKey = REDIS_KEYS.leaderboard(periodType, periodStartStr);
  const top10Key = REDIS_KEYS.top10(periodType, periodStartStr);
  await redis.del(cacheKey, top10Key);

  // Invalidate individual student score caches
  for (const entry of entries) {
    const scoreKey = REDIS_KEYS.studentScore(entry.studentProfileId, periodType, periodStartStr);
    await redisDel(scoreKey);
  }
  await job.log(`Cache cleared successfully.`);

  // ── Update calculation log ─────────────────────────────────────────────────
  await prisma.leaderboardCalculationLog.update({
    where: { periodType_periodStart: { periodType, periodStart } },
    data: {
      totalStudents: snapshots.length,
      calculatedCount: entries.length,
      completedAt: new Date(),
    },
  });

  await job.updateProgress(100);

  console.log(
    `[LeaderboardCalcWorker] Done. ${entries.length} students scored. ` +
    `Top score: ${entries[0]?.totalScore ?? 0}. Cache invalidated.`
  );

  return { calculatedCount: entries.length };
}

// ──────────────────────────────────────────────────────────────────────────────
// Worker instance
// ──────────────────────────────────────────────────────────────────────────────

export const leaderboardCalcWorker = new Worker<LeaderboardCalcJobData>(
  QUEUE_NAMES.LEADERBOARD_CALC,
  async (job) => {
    if (job.name === 'calc-leaderboard') {
      return processLeaderboardCalc(job);
    }
  },
  {
    connection,
    concurrency: 1, // Only one calculation at a time
  }
);

leaderboardCalcWorker.on('completed', (job, result) => {
  logger.job.success('leaderboard-calc', { jobId: job.id, calculatedCount: result?.calculatedCount });
});

leaderboardCalcWorker.on('failed', (job, err) => {
  logger.job.fail('leaderboard-calc', { jobId: job?.id, error: err.message });
});

