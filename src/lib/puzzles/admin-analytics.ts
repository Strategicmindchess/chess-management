import "server-only";

import { formatInTimeZone } from "date-fns-tz";
import { prisma } from "@/lib/prisma";
import { TIME_ZONE } from "@/lib/timezone";
import { getPuzzleSettings, periodRange, rankRows, studentTotals, type StudentRow } from "./service";

/** "2026-12" for a month, or "all" for all time. */
export type ReportScope = string;

export function currentMonthKey() {
  return formatInTimeZone(new Date(), TIME_ZONE, "yyyy-MM");
}

export function isMonthKey(v: string | null | undefined): v is string {
  return !!v && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
}

function scopeRange(scope: ReportScope) {
  return isMonthKey(scope) ? periodRange("MONTHLY", scope) : { from: null, to: null };
}

function summarise(rows: StudentRow[]) {
  const attempts = rows.reduce((s, r) => s + r.attempts, 0);
  const correct = rows.reduce((s, r) => s + r.correct, 0);
  return {
    activeSolvers: rows.filter((r) => r.attempts > 0).length,
    attempts,
    correct,
    incorrect: attempts - correct,
    accuracy: attempts ? Math.round((correct / attempts) * 1000) / 10 : 0,
    points: Math.round(rows.reduce((s, r) => s + r.points, 0) * 10) / 10,
  };
}

export async function getOverview(scope: ReportScope) {
  const [totalStudents, puzzleCount, rows] = await Promise.all([
    prisma.studentProfile.count({ where: { user: { isActive: true } } }),
    prisma.puzzle.count({ where: { isActive: true } }),
    studentTotals(scopeRange(scope)),
  ]);
  return { totalStudents, puzzleCount, ...summarise(rows) };
}

/** Month leaderboard plus the six months up to it for comparison. */
export async function getMonthlyReport(monthKey: string) {
  const key = isMonthKey(monthKey) ? monthKey : currentMonthKey();
  const leaderboard = rankRows(await studentTotals(periodRange("MONTHLY", key)));
  const [y, m] = key.split("-").map(Number);
  const months = Array.from({ length: 6 }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (5 - i), 1));
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  });
  const comparison = await Promise.all(
    months.map(async (mk) => ({ month: mk, ...summarise(await studentTotals(periodRange("MONTHLY", mk))) })),
  );
  return { month: key, leaderboard, comparison };
}

export async function getDifficultyReport(scope: ReportScope) {
  const settings = await getPuzzleSettings();
  const r = scopeRange(scope);
  const finished = r.from ? { finishedAt: { gte: r.from, ...(r.to ? { lt: r.to } : {}) } } : {};
  const [grouped, available] = await Promise.all([
    prisma.puzzleAttempt.groupBy({
      by: ["level", "status"],
      where: { status: { not: "IN_PROGRESS" }, ...finished },
      _count: { _all: true },
      _sum: { points: true },
    }),
    Promise.all(
      settings.levels.map((l) =>
        prisma.puzzle.count({ where: { isActive: true, rating: { gte: l.minRating, lte: l.maxRating } } }),
      ),
    ),
  ]);
  return settings.levels.map((l, i) => {
    const rows = grouped.filter((g) => g.level === l.key);
    const attempts = rows.reduce((s, g) => s + g._count._all, 0);
    const correct = rows.filter((g) => g.status === "SOLVED").reduce((s, g) => s + g._count._all, 0);
    return {
      level: l.label,
      ratingRange: `${l.minRating}–${l.maxRating}`,
      basePoints: l.basePoints,
      enabled: l.enabled,
      puzzlesAvailable: available[i],
      attempts,
      correct,
      incorrect: attempts - correct,
      accuracy: attempts ? Math.round((correct / attempts) * 1000) / 10 : 0,
      points: Math.round(rows.reduce((s, g) => s + Number(g._sum.points ?? 0), 0) * 10) / 10,
    };
  });
}

/** Every active student (also those with no puzzle activity), with batches. */
export async function getStudentReport(scope: ReportScope) {
  const [students, rows] = await Promise.all([
    prisma.studentProfile.findMany({
      where: { user: { isActive: true } },
      select: {
        id: true,
        user: { select: { name: true, email: true } },
        enrollments: { where: { batch: { isActive: true } }, select: { batch: { select: { name: true } } } },
      },
    }),
    studentTotals(scopeRange(scope)),
  ]);
  const byId = new Map(rows.map((r) => [r.studentProfileId, r]));
  return students
    .map((s) => {
      const r = byId.get(s.id);
      return {
        studentProfileId: s.id,
        name: s.user.name,
        email: s.user.email,
        batches: s.enrollments.map((e) => e.batch.name).join(", "),
        attempts: r?.attempts ?? 0,
        correct: r?.correct ?? 0,
        incorrect: r?.incorrect ?? 0,
        accuracy: r?.accuracy ?? 0,
        points: r?.points ?? 0,
        uniqueSolves: r?.uniqueSolves ?? 0,
        activeDays: r?.activeDays ?? 0,
      };
    })
    .sort((a, b) => b.points - a.points || b.attempts - a.attempts || a.name.localeCompare(b.name));
}

export async function getBatchReport(scope: ReportScope) {
  const [batches, rows] = await Promise.all([
    prisma.batch.findMany({
      where: { isActive: true },
      select: { id: true, name: true, code: true, students: { select: { studentProfileId: true } } },
      orderBy: { name: "asc" },
    }),
    studentTotals(scopeRange(scope)),
  ]);
  const byId = new Map(rows.map((r) => [r.studentProfileId, r]));
  return batches
    .map((b) => {
      const members = b.students.map((s) => byId.get(s.studentProfileId)).filter((x): x is StudentRow => !!x);
      const sum = summarise(members);
      return {
        batch: b.name,
        code: b.code,
        students: b.students.length,
        ...sum,
        avgPoints: b.students.length ? Math.round((sum.points / b.students.length) * 10) / 10 : 0,
      };
    })
    .sort((a, b) => b.points - a.points || a.batch.localeCompare(b.batch));
}

export async function getAuditLog(limit = 40) {
  const logs = await prisma.puzzleAuditLog.findMany({ orderBy: { createdAt: "desc" }, take: limit });
  const actors = await prisma.user.findMany({
    where: { id: { in: [...new Set(logs.map((l) => l.actorUserId))] } },
    select: { id: true, name: true },
  });
  const names = new Map(actors.map((a) => [a.id, a.name]));
  return logs.map((l) => ({
    id: l.id,
    action: l.action,
    actor: names.get(l.actorUserId) ?? "Unknown",
    details: l.details,
    createdAt: l.createdAt.toISOString(),
  }));
}
