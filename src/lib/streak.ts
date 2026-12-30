import { formatInTimeZone } from "date-fns-tz";
import { prisma } from "@/lib/prisma";
import { POINTS } from "@/lib/leaderboard-config";

/**
 * The daily puzzle streak: a day counts when the student solves at least 5
 * puzzles on the SMC website that day (Indian time). Days in a row earn the
 * leaderboard's consistency points.
 */
export const STREAK_PUZZLES_A_DAY = 5;

/**
 * Weeks and months that start on or after this day use the puzzle streak.
 * Earlier ones keep the Chess.com/Lichess streak they were played with, so
 * nobody loses points in the last days of a month.
 */
const SMC_STREAK_FROM = Date.UTC(2027, 0, 1);
export const usesSmcStreak = (periodStart: Date | string) => new Date(periodStart).getTime() >= SMC_STREAK_FROM;

export const STREAK_STEPS = [
  { days: 7, points: POINTS.STREAK_7 },
  { days: 14, points: POINTS.STREAK_14 },
  { days: 21, points: POINTS.STREAK_21 },
  { days: 30, points: POINTS.STREAK_30 },
] as const;

/** Consistency points for a streak (0 below 7 days). */
export function streakPoints(days: number): number {
  return STREAK_STEPS.reduce((best, s) => (days >= s.days ? s.points : best), 0);
}

const LOOK_BACK_DAYS = 120;
const dayKey = (d: Date) => d.toISOString().slice(0, 10);
const shift = (key: string, days: number) => dayKey(new Date(Date.parse(`${key}T00:00:00Z`) + days * 86_400_000));
export const istToday = (now = new Date()) => formatInTimeZone(now, "Asia/Kolkata", "yyyy-MM-dd");

/** Days in a row up to `today`. A day that isn't finished yet doesn't break the streak. */
export function streakLength(activeDays: Iterable<string>, today: string): number {
  const days = new Set(activeDays);
  let at = days.has(today) ? today : shift(today, -1);
  let n = 0;
  while (days.has(at)) {
    n++;
    at = shift(at, -1);
  }
  return n;
}

/** The streak of each student as it stands now, or as it stood when a past period ended. */
export async function smcStreaks(studentProfileIds: string[], periodEnd?: Date): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!studentProfileIds.length) return out;
  const now = istToday();
  const last = periodEnd ? dayKey(periodEnd) : now;
  const today = last < now ? last : now;
  const rows = await prisma.puzzleDailyActivity.findMany({
    where: {
      studentProfileId: { in: studentProfileIds },
      correct: { gte: STREAK_PUZZLES_A_DAY },
      day: { gte: new Date(`${shift(today, -LOOK_BACK_DAYS)}T00:00:00Z`), lte: new Date(`${today}T00:00:00Z`) },
    },
    select: { studentProfileId: true, day: true },
  });
  const byStudent = new Map<string, string[]>();
  for (const r of rows) {
    const list = byStudent.get(r.studentProfileId!) ?? [];
    list.push(dayKey(r.day));
    byStudent.set(r.studentProfileId!, list);
  }
  for (const [id, days] of byStudent) out.set(id, streakLength(days, today));
  return out;
}

export type MyStreak = {
  days: number;
  /** Puzzles solved today, and how many a day needs. */
  today: number;
  goal: number;
  /** Consistency points the streak is worth now (1,000-point scale). */
  points: number;
  next: { days: number; points: number } | null;
};

/** One student's own streak, for the Puzzles page and the dashboard. */
export async function myStreak(studentProfileId: string): Promise<MyStreak> {
  const today = istToday();
  const rows = await prisma.puzzleDailyActivity.findMany({
    where: { studentProfileId, day: { gte: new Date(`${shift(today, -LOOK_BACK_DAYS)}T00:00:00Z`) } },
    select: { day: true, correct: true },
  });
  const days = streakLength(rows.filter((r) => r.correct >= STREAK_PUZZLES_A_DAY).map((r) => dayKey(r.day)), today);
  return {
    days,
    today: rows.find((r) => dayKey(r.day) === today)?.correct ?? 0,
    goal: STREAK_PUZZLES_A_DAY,
    points: streakPoints(days),
    next: STREAK_STEPS.find((s) => s.days > days) ?? null,
  };
}
