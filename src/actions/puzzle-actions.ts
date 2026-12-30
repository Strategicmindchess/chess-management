"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/dal";
import { Role } from "@/lib/enums";
import { Prisma, type PuzzleComplexity } from "@/generated/prisma/client";
import { myStreak } from "@/lib/streak";
import { COMPLEXITY_KEYS } from "@/lib/puzzles/config";
import { refreshLeaderboardSoon } from "@/lib/puzzles/leaderboard-counts";
import {
  getLeaderboard,
  getStudentStats,
  savePuzzleSettings,
  solverFor,
  startPuzzle,
  submitPuzzleMove,
  type Period,
  type PuzzleSettingsData,
} from "@/lib/puzzles/service";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

async function wrap<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (err) {
    // Let auth redirects through.
    if ((err as { digest?: string })?.digest?.startsWith?.("NEXT_REDIRECT")) throw err;
    return { ok: false, error: err instanceof Error ? err.message : "Something went wrong." };
  }
}

/** Students and coaches both solve puzzles (and share one leaderboard). */
async function currentSolver() {
  const user = await requireRole([Role.STUDENT, Role.TEACHER]);
  return solverFor(user.id);
}

const PERIODS: Period[] = ["WEEKLY", "MONTHLY", "OVERALL"];

// ─── Student ─────────────────────────────────────────────────────────────────

export async function startPuzzleAction(level: string) {
  return wrap(async () => startPuzzle(await currentSolver(), level));
}

export async function submitPuzzleMoveAction(attemptId: string, ply: number, uci: string) {
  return wrap(async () => {
    if (!Number.isInteger(ply) || ply < 0 || ply > 40) throw new Error("Invalid move number.");
    const solver = await currentSolver();
    const r = await submitPuzzleMove(solver.userId, String(attemptId), ply, String(uci));
    if (solver.studentProfileId && (r.result === "solved" || r.result === "wrong")) void refreshLeaderboardSoon();
    return r;
  });
}

export async function getMyPuzzleStatsAction() {
  return wrap(async () => getStudentStats((await currentSolver()).userId));
}

/** The student's daily puzzle streak (null for coaches). */
export async function getMyStreakAction() {
  return wrap(async () => {
    const { studentProfileId } = await currentSolver();
    return studentProfileId ? myStreak(studentProfileId) : null;
  });
}

export async function getPuzzleLeaderboardAction(period: Period) {
  return wrap(async () => {
    const { userId } = await currentSolver();
    const p = PERIODS.includes(period) ? period : "MONTHLY";
    const board = await getLeaderboard(p);
    if (!board.leaderboardEnabled) return { enabled: false as const };
    return {
      enabled: true as const,
      // Everyone, so the page can filter Students / Coaches itself.
      top: board.rows.slice(0, 100),
      me: board.rows.find((r) => r.userId === userId) ?? null,
      badges: board.badges,
      minAttemptsForAccuracyBadge: board.minAttemptsForAccuracyBadge,
    };
  });
}

// ─── Admin ───────────────────────────────────────────────────────────────────

export async function savePuzzleSettingsAction(settings: PuzzleSettingsData) {
  return wrap(async () => {
    const admin = await requireRole([Role.ADMIN]);
    await savePuzzleSettings(admin.id, settings);
    revalidatePath("/admin/puzzles");
    revalidatePath("/student/puzzles");
    return true;
  });
}

export async function findPuzzleAction(puzzleId: string) {
  return wrap(async () => {
    await requireRole([Role.ADMIN]);
    const p = await prisma.puzzle.findUnique({
      where: { id: String(puzzleId).trim() },
      select: { id: true, rating: true, themes: true, autoComplexity: true, complexityOverride: true, isActive: true },
    });
    if (!p) throw new Error("No puzzle with that ID.");
    return p;
  });
}

/** Admin override of a puzzle's class (null = use the automatic class). */
export async function overridePuzzleClassAction(puzzleId: string, complexity: PuzzleComplexity | null, isActive: boolean) {
  return wrap(async () => {
    const admin = await requireRole([Role.ADMIN]);
    if (complexity && !COMPLEXITY_KEYS.includes(complexity)) throw new Error("Unknown class.");
    const before = await prisma.puzzle.findUniqueOrThrow({ where: { id: puzzleId } });
    await prisma.$transaction([
      prisma.puzzle.update({ where: { id: puzzleId }, data: { complexityOverride: complexity, isActive: !!isActive } }),
      prisma.puzzleAuditLog.create({
        data: {
          actorUserId: admin.id,
          action: "PUZZLE_UPDATED",
          details: {
            puzzleId,
            before: { complexityOverride: before.complexityOverride, isActive: before.isActive },
            after: { complexityOverride: complexity, isActive: !!isActive },
          },
        },
      }),
    ]);
    return true;
  });
}

/** Manual score correction: adds (or removes) points, always audited. */
export async function correctPuzzleScoreAction(studentProfileId: string, points: number, reason: string) {
  return wrap(async () => {
    const admin = await requireRole([Role.ADMIN]);
    const value = Number(points);
    if (!Number.isFinite(value) || value === 0 || Math.abs(value) > 10000) throw new Error("Enter a non-zero number of points.");
    if (!reason || reason.trim().length < 5) throw new Error("Please give a reason (at least 5 characters).");
    const student = await prisma.studentProfile.findUnique({ where: { id: studentProfileId }, select: { id: true, userId: true, user: { select: { name: true } } } });
    if (!student) throw new Error("Student not found.");
    await prisma.$transaction([
      prisma.puzzleScoreAdjustment.create({
        data: { userId: student.userId, studentProfileId, points: new Prisma.Decimal(value), reason: reason.trim(), adminUserId: admin.id },
      }),
      prisma.puzzleAuditLog.create({
        data: {
          actorUserId: admin.id,
          action: "SCORE_CORRECTED",
          details: { studentProfileId, studentName: student.user.name, points: value, reason: reason.trim() },
        },
      }),
    ]);
    revalidatePath("/admin/puzzles");
    return true;
  });
}
