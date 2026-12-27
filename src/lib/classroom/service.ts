import "server-only";

import { formatInTimeZone } from "date-fns-tz";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { TIME_ZONE, getISTDayBounds, isClassLive, isClassPast } from "@/lib/timezone";
import { refreshLeaderboardSoon } from "@/lib/puzzles/leaderboard-counts";
import { getPuzzleSettings, recordClassroomPuzzle } from "@/lib/puzzles/service";
import { themeLabel } from "@/lib/puzzles/config";
import { bump } from "./live";
import * as swiss from "@/lib/tournaments/service";
import { checkFen, checkPuzzleMove, liveReply, matchAnswer, playLine, swissPairings, type SwissPlayer } from "./chess-logic";
import { createClassGame, fetchGameOutcome, LichessUnavailable, TIME_CONTROLS } from "./lichess-games";

// ─── Points (shown to everyone in the Leaderboard tab) ──────────────────────

export const CLASS_POINTS = {
  tournamentPerPoint: 10, // win 10, draw 5, bye 10
  racerPerSolve: 5,
  royalePerPoint: 10, // round win 10, draw 5, bye 10
};

const PRESENT_MS = 60_000;

// ─── Who is looking ─────────────────────────────────────────────────────────

export type Viewer = {
  userId: string;
  name: string;
  role: "ADMIN" | "TEACHER" | "STUDENT";
  studentProfileId: string | null;
  coachProfileId: string | null;
};

export type Ctx = {
  viewer: Viewer;
  canManage: boolean;
  session: { id: string; status: "OPEN" | "ENDED"; version: number; batchId: string; classInstanceId: string; pointsCorrect: number; pointsFirstBonus: number; pointsWrong: number; pointsHint: number; answerTimeSec: number; chatEnabled: boolean };
  instance: { id: string; date: Date; startTime: string; endTime: string; lectureName: string | null; meetLink: string };
  batch: { id: string; name: string; code: string; coachProfileId: string | null };
};

export class ClassroomError extends Error {}

export async function getClassroomSettings() {
  const s = await prisma.classroomSettings.findUnique({ where: { id: "default" } });
  return { enabled: s?.enabled ?? true, coachesCanAwardStars: s?.coachesCanAwardStars ?? true, coachesCanResetScores: s?.coachesCanResetScores ?? true };
}

export async function toViewer(user: { id: string; name: string; role: string }): Promise<Viewer> {
  const [student, coach] = await Promise.all([
    user.role === "STUDENT" ? prisma.studentProfile.findUnique({ where: { userId: user.id }, select: { id: true } }) : null,
    user.role === "TEACHER" ? prisma.coachProfile.findUnique({ where: { userId: user.id }, select: { id: true } }) : null,
  ]);
  return {
    userId: user.id,
    name: user.name,
    role: user.role as Viewer["role"],
    studentProfileId: student?.id ?? null,
    coachProfileId: coach?.id ?? null,
  };
}

const istDay = (d: Date) => formatInTimeZone(d, TIME_ZONE, "yyyy-MM-dd");

/**
 * Opens (or creates) the classroom for a class instance, after checking the
 * viewer belongs to that batch. Students can only start it on the class day;
 * a classroom that already exists stays viewable (results are kept).
 */
export async function openClassroom(viewer: Viewer, classInstanceId: string): Promise<Ctx> {
  const instance = await prisma.classInstance.findUnique({
    where: { id: classInstanceId },
    select: {
      id: true, date: true, startTime: true, endTime: true, lectureName: true, coachProfileId: true, meetLinkOverride: true, status: true,
      batch: { select: { id: true, name: true, code: true, coachProfileId: true, meetLink: true } },
    },
  });
  if (!instance) throw new ClassroomError("Class not found.");
  await assertMember(viewer, instance.batch.id, instance.batch.coachProfileId, instance.coachProfileId);

  let session = await prisma.classroomSession.findUnique({ where: { classInstanceId } });
  if (!session) {
    const settings = await getClassroomSettings();
    if (!settings.enabled && viewer.role !== "ADMIN") throw new ClassroomError("The interactive classroom is switched off right now.");
    if (instance.status === "CANCELLED") throw new ClassroomError("This class was cancelled.");
    if (viewer.role === "STUDENT" && istDay(instance.date) !== istDay(new Date())) {
      throw new ClassroomError("The classroom opens on the day of the class.");
    }
    session = await prisma.classroomSession.upsert({
      where: { classInstanceId },
      create: { classInstanceId, batchId: instance.batch.id },
      update: {},
    });
  } else if (session.status === "ENDED" && instance.status !== "CANCELLED" && !isClassPast(instance.date, instance.endTime)) {
    // The classroom stays open for the whole class time: if it was closed
    // early (someone left with the old "End class" button), open it again.
    session = await prisma.classroomSession.update({
      where: { id: session.id },
      data: { status: "OPEN", endedAt: null, version: { increment: 1 } },
    });
    await bump(session.id).catch(() => undefined);
  }
  return buildCtx(viewer, session, instance);
}

export async function loadCtx(viewer: Viewer, sessionId: string): Promise<Ctx> {
  const session = await prisma.classroomSession.findUnique({ where: { id: sessionId } });
  if (!session) throw new ClassroomError("Classroom not found.");
  const instance = await prisma.classInstance.findUnique({
    where: { id: session.classInstanceId },
    select: {
      id: true, date: true, startTime: true, endTime: true, lectureName: true, coachProfileId: true, meetLinkOverride: true, status: true,
      batch: { select: { id: true, name: true, code: true, coachProfileId: true, meetLink: true } },
    },
  });
  if (!instance) throw new ClassroomError("Class not found.");
  await assertMember(viewer, instance.batch.id, instance.batch.coachProfileId, instance.coachProfileId);
  return buildCtx(viewer, session, instance);
}

async function assertMember(viewer: Viewer, batchId: string, batchCoach: string | null, instanceCoach: string | null) {
  if (viewer.role === "ADMIN") return;
  if (viewer.role === "TEACHER") {
    if (viewer.coachProfileId && (viewer.coachProfileId === batchCoach || viewer.coachProfileId === instanceCoach)) return;
    throw new ClassroomError("This classroom belongs to another coach's batch.");
  }
  if (viewer.role === "STUDENT" && viewer.studentProfileId) {
    const m = await prisma.batchStudent.findUnique({
      where: { batchId_studentProfileId: { batchId, studentProfileId: viewer.studentProfileId } },
      select: { id: true },
    });
    if (m) return;
  }
  throw new ClassroomError("You are not in this batch.");
}

function buildCtx(
  viewer: Viewer,
  session: Ctx["session"] & Record<string, unknown>,
  instance: {
    id: string; date: Date; startTime: string; endTime: string; lectureName: string | null; meetLinkOverride: string | null;
    batch: { id: string; name: string; code: string; coachProfileId: string | null; meetLink: string };
  },
): Ctx {
  return {
    viewer,
    canManage: viewer.role === "ADMIN" || viewer.role === "TEACHER",
    session: {
      id: session.id, status: session.status, version: session.version, batchId: session.batchId, classInstanceId: session.classInstanceId,
      pointsCorrect: session.pointsCorrect, pointsFirstBonus: session.pointsFirstBonus, pointsWrong: session.pointsWrong,
      pointsHint: Number(session.pointsHint ?? 2), answerTimeSec: Number(session.answerTimeSec ?? 120), chatEnabled: session.chatEnabled !== false,
    },
    instance: {
      id: instance.id, date: instance.date, startTime: instance.startTime, endTime: instance.endTime, lectureName: instance.lectureName,
      meetLink: instance.meetLinkOverride || instance.batch.meetLink,
    },
    batch: { id: instance.batch.id, name: instance.batch.name, code: instance.batch.code, coachProfileId: instance.batch.coachProfileId },
  };
}

function requireManage(ctx: Ctx) {
  if (!ctx.canManage) throw new ClassroomError("Only the coach can do that.");
}
function requireOpen(ctx: Ctx) {
  if (ctx.session.status !== "OPEN") throw new ClassroomError("This class has ended. Results are saved and read-only.");
}
function requireStudent(ctx: Ctx): string {
  if (!ctx.viewer.studentProfileId || ctx.viewer.role !== "STUDENT") throw new ClassroomError("Only students can do that.");
  return ctx.viewer.studentProfileId;
}

/** Puzzle challenges: a student plays as their profile, a coach who joins in as "coach:<userId>". */
const COACH_KEY = "coach:";
function playerKey(ctx: Ctx): string | null {
  if (ctx.viewer.role === "STUDENT") return ctx.viewer.studentProfileId;
  return ctx.canManage ? COACH_KEY + ctx.viewer.userId : null;
}

async function audit(ctx: Ctx, action: string, detail: Record<string, unknown> = {}) {
  await prisma.classroomAudit.create({
    data: { batchId: ctx.batch.id, sessionId: ctx.session.id, actorUserId: ctx.viewer.userId, action, detail: detail as Prisma.InputJsonValue },
  });
}

/** Marks the viewer as connected (called by the live stream every ~20 s). */
export async function touchPresence(ctx: Ctx) {
  await prisma.classroomPresence.upsert({
    where: { sessionId_userId: { sessionId: ctx.session.id, userId: ctx.viewer.userId } },
    create: { sessionId: ctx.session.id, userId: ctx.viewer.userId, studentProfileId: ctx.viewer.studentProfileId, role: ctx.viewer.role },
    update: { lastSeenAt: new Date() },
  });
}

// ─── Batch roster ───────────────────────────────────────────────────────────

type RosterRow = { studentProfileId: string; userId: string; name: string; lichess: string | null };

async function roster(batchId: string): Promise<RosterRow[]> {
  const rows = await prisma.batchStudent.findMany({
    where: { batchId },
    select: {
      student: {
        select: { id: true, userId: true, lichessId: true, user: { select: { name: true, isActive: true } }, chessAccount: { select: { lichessUsername: true } } },
      },
    },
  });
  return rows
    .filter((r) => r.student.user.isActive)
    .map((r) => ({
      studentProfileId: r.student.id,
      userId: r.student.userId,
      name: r.student.user.name,
      lichess: (r.student.chessAccount?.lichessUsername || r.student.lichessId || "").trim() || null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// ─── Live Board ─────────────────────────────────────────────────────────────

const ANSWER_GRACE_MS = 2000;
export const ANSWER_TIMES = [0, 30, 60, 90, 120, 180, 300, 600];

/** Share of the points for the n-th try: full, then half, then a quarter. */
const tryShare = (n: number) => (n <= 1 ? 1 : n === 2 ? 0.5 : 0.25);

type PosPoints = { pointsCorrect: number; pointsFirstBonus: number; pointsWrong: number; pointsHint: number };

/** Points for a student's row on one position. */
export function livePoints(p: PosPoints, a: { correct: boolean; attempts: number; firstCorrect: boolean; hintUsed: boolean }) {
  let pts = 0;
  if (a.correct) pts = Math.round(p.pointsCorrect * tryShare(a.attempts)) + (a.firstCorrect ? p.pointsFirstBonus : 0);
  else if (a.attempts > 0) pts = p.pointsWrong;
  return pts - (a.hintUsed ? p.pointsHint : 0);
}

/** What the next correct try would be worth (shown to the student). */
const nextTryPoints = (p: PosPoints, triesSoFar: number, hintUsed: boolean) =>
  Math.round(p.pointsCorrect * tryShare(triesSoFar + 1)) - (hintUsed ? p.pointsHint : 0);

const timeIsUp = (p: { endsAt: Date | null }) => Boolean(p.endsAt && Date.now() > p.endsAt.getTime() + ANSWER_GRACE_MS);

export async function updateScoring(ctx: Ctx, s: { correct: number; firstBonus: number; wrong: number; hint?: number; timeSec?: number }) {
  requireManage(ctx);
  requireOpen(ctx);
  const clamp = (n: number) => Math.max(-50, Math.min(100, Math.round(Number(n) || 0)));
  const hint = Math.max(0, Math.min(50, Math.round(Number(s.hint ?? ctx.session.pointsHint) || 0)));
  const timeSec = ANSWER_TIMES.includes(Number(s.timeSec)) ? Number(s.timeSec) : ctx.session.answerTimeSec;
  await prisma.classroomSession.update({
    where: { id: ctx.session.id },
    data: { pointsCorrect: clamp(s.correct), pointsFirstBonus: clamp(s.firstBonus), pointsWrong: clamp(s.wrong), pointsHint: hint, answerTimeSec: timeSec },
  });
  await audit(ctx, "SCORING_CHANGED", { correct: clamp(s.correct), firstBonus: clamp(s.firstBonus), wrong: clamp(s.wrong), hint, timeSec });
  await bump(ctx.session.id);
}

export async function publishPosition(
  ctx: Ctx,
  input: { fen: string; orientation: string; answers: string[][]; hint?: string; theme?: string; timeLimitSec?: number },
) {
  requireManage(ctx);
  requireOpen(ctx);
  const fenError = checkFen(input.fen);
  if (fenError) throw new ClassroomError(`That position can't be played: ${fenError}`);
  const answers = (input.answers ?? []).filter((l) => Array.isArray(l) && l.length > 0).slice(0, 10);
  if (answers.length === 0) throw new ClassroomError("Add at least one accepted answer before publishing.");
  for (const line of answers) {
    if (line.length > 20 || !playLine(input.fen, line)) throw new ClassroomError("One of the accepted answers is not legal in this position.");
  }
  const timeLimitSec = ANSWER_TIMES.includes(Number(input.timeLimitSec)) ? Number(input.timeLimitSec) : ctx.session.answerTimeSec;
  const now = new Date();
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"classroom:" + ctx.session.id}))`;
    await tx.livePosition.updateMany({ where: { sessionId: ctx.session.id, status: "LIVE" }, data: { status: "CLOSED", closedAt: now } });
    const last = await tx.livePosition.findFirst({ where: { sessionId: ctx.session.id }, orderBy: { seq: "desc" }, select: { seq: true } });
    await tx.livePosition.create({
      data: {
        sessionId: ctx.session.id,
        seq: (last?.seq ?? 0) + 1,
        fen: input.fen,
        orientation: input.orientation === "black" ? "black" : "white",
        answers,
        theme: input.theme?.trim().slice(0, 40) || null,
        hint: input.hint?.trim().slice(0, 300) || null,
        pointsCorrect: ctx.session.pointsCorrect,
        pointsFirstBonus: ctx.session.pointsFirstBonus,
        pointsWrong: ctx.session.pointsWrong,
        pointsHint: ctx.session.pointsHint,
        timeLimitSec,
        endsAt: timeLimitSec > 0 ? new Date(now.getTime() + timeLimitSec * 1000) : null,
        publishedAt: now,
        createdByUserId: ctx.viewer.userId,
      },
    });
  });
  await audit(ctx, "POSITION_PUBLISHED", { fen: input.fen, answers: answers.length, timeLimitSec });
  await bump(ctx.session.id);
}

export async function updatePosition(ctx: Ctx, positionId: string, change: "hint" | "solution" | "close" | "time") {
  requireManage(ctx);
  const pos = await prisma.livePosition.findFirst({ where: { id: positionId, sessionId: ctx.session.id } });
  if (!pos) throw new ClassroomError("Position not found.");
  const closed = { status: "CLOSED" as const, closedAt: pos.closedAt ?? new Date() };
  await prisma.livePosition.update({
    where: { id: pos.id },
    data:
      change === "hint"
        ? { hintShown: true }
        : change === "solution"
          ? { solutionShown: true, ...closed }
          : change === "time"
            ? // One more minute on the clock (only while answers are open).
              pos.status === "LIVE"
              ? { endsAt: new Date(Math.max(Date.now(), pos.endsAt?.getTime() ?? Date.now()) + 60_000), timeLimitSec: pos.timeLimitSec + 60 }
              : {}
            : closed,
  });
  await bump(ctx.session.id);
}

/** A student takes the hint for themselves (costs points; the coach can also show it to everyone for free). */
export async function takeHint(ctx: Ctx, positionId: string) {
  const studentProfileId = requireStudent(ctx);
  requireOpen(ctx);
  await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"live:" + positionId}))`;
    const pos = await tx.livePosition.findFirst({ where: { id: positionId, sessionId: ctx.session.id } });
    if (!pos) throw new ClassroomError("Position not found.");
    if (!pos.hint) throw new ClassroomError("There's no hint for this puzzle.");
    if (pos.hintShown) return;
    if (pos.status !== "LIVE" || timeIsUp(pos)) throw new ClassroomError("Answers are closed for this puzzle.");
    const existing = await tx.liveAnswer.findUnique({ where: { positionId_studentProfileId: { positionId, studentProfileId } } });
    if (existing?.correct) throw new ClassroomError("You've already solved it!");
    if (existing?.hintUsed) return;
    const row = { correct: false, attempts: existing?.attempts ?? 0, firstCorrect: false, hintUsed: true };
    const points = livePoints(pos, row);
    if (existing) await tx.liveAnswer.update({ where: { id: existing.id }, data: { hintUsed: true, points } });
    else await tx.liveAnswer.create({ data: { positionId, studentProfileId, moves: "", san: "", correct: false, attempts: 0, hintUsed: true, points } });
  });
  await bump(ctx.session.id);
}

/**
 * A student's try. Wrong tries can be retried until the puzzle closes or time
 * runs out: the 1st correct try earns full points, the 2nd half, the 3rd and
 * later a quarter. `triesSoFar` is how many tries the student's screen knew
 * about, so a double tap can't count twice.
 */
export async function submitLiveAnswer(ctx: Ctx, positionId: string, line: string[], triesSoFar?: number) {
  const studentProfileId = requireStudent(ctx);
  requireOpen(ctx);
  if (!Array.isArray(line) || line.length === 0 || line.length > 20) throw new ClassroomError("Play your answer on the board first.");
  const result = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"live:" + positionId}))`;
    const pos = await tx.livePosition.findFirst({ where: { id: positionId, sessionId: ctx.session.id } });
    if (!pos) throw new ClassroomError("Position not found.");
    const existing = await tx.liveAnswer.findUnique({ where: { positionId_studentProfileId: { positionId, studentProfileId } } });
    const sameAsBefore = existing && existing.attempts > 0 && typeof triesSoFar === "number" && triesSoFar < existing.attempts;
    if (existing?.correct || sameAsBefore) {
      return { duplicate: true, correct: existing!.correct, points: existing!.points, firstCorrect: existing!.firstCorrect, san: existing!.san, attempts: existing!.attempts };
    }
    if (pos.status !== "LIVE") throw new ClassroomError("Answers are closed for this puzzle.");
    if (timeIsUp(pos)) throw new ClassroomError("Time's up — answers are closed for this puzzle.");
    const m = matchAnswer(pos.fen, line, pos.answers as string[][]);
    if (!m.legal) throw new ClassroomError("That line isn't legal from this position.");
    const attempts = (existing?.attempts ?? 0) + 1;
    const hintUsed = existing?.hintUsed ?? false;
    // Bonus: the first student to solve it on their first try.
    const firstCorrect = m.correct && attempts === 1 && (await tx.liveAnswer.count({ where: { positionId, firstCorrect: true } })) === 0;
    const points = livePoints(pos, { correct: m.correct, attempts, firstCorrect, hintUsed });
    const san = m.sans.join(" ");
    const data = { moves: line.join(" "), san, correct: m.correct, firstCorrect, points, attempts, submittedAt: new Date() };
    if (existing) await tx.liveAnswer.update({ where: { id: existing.id }, data });
    else await tx.liveAnswer.create({ data: { positionId, studentProfileId, hintUsed, ...data } });
    return { duplicate: false, correct: m.correct, points, firstCorrect, san, attempts };
  });
  if (!result.duplicate) await bump(ctx.session.id);
  return result;
}

/**
 * A student's move on the Live Board. The student plays only their own side:
 * when the moves so far follow one of the coach's lines, the other side's
 * reply comes back to be played on the board automatically. A line that is
 * complete (or a move that leaves every accepted line) is checked as a try.
 */
export async function liveStep(ctx: Ctx, positionId: string, line: string[], triesSoFar?: number) {
  requireStudent(ctx);
  requireOpen(ctx);
  if (!Array.isArray(line) || line.length === 0 || line.length > 20) throw new ClassroomError("Play your move on the board first.");
  const pos = await prisma.livePosition.findFirst({ where: { id: positionId, sessionId: ctx.session.id }, select: { fen: true, answers: true, status: true, endsAt: true } });
  if (!pos) throw new ClassroomError("Position not found.");
  if (pos.status !== "LIVE") throw new ClassroomError("Answers are closed for this puzzle.");
  if (timeIsUp(pos)) throw new ClassroomError("Time's up — answers are closed for this puzzle.");
  const answers = pos.answers as string[][];
  const m = matchAnswer(pos.fen, line, answers);
  if (!m.legal) throw new ClassroomError("That move isn't legal here.");
  if (!m.correct) {
    const next = liveReply(pos.fen, line, answers);
    if (next && !next.complete) return { reply: next.reply, result: null };
    if (next) return { reply: next.reply, result: await submitLiveAnswer(ctx, positionId, [...line, next.reply], triesSoFar) };
  }
  return { reply: null, result: await submitLiveAnswer(ctx, positionId, line, triesSoFar) };
}

// ─── Class tournament (on the SMC board) ────────────────────────────────────

/** Runs a tournament step, passing its message (e.g. "choose a username") through to the screen. */
async function viaSwiss<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof swiss.TournamentError) throw new ClassroomError(e.message);
    throw e;
  }
}

async function ownSwiss(ctx: Ctx, tournamentId: string) {
  const t = await prisma.swissTournament.findFirst({ where: { id: tournamentId, classSessionId: ctx.session.id }, select: { id: true } });
  if (!t) throw new ClassroomError("Tournament not found in this class.");
}

/** The coach sets up a mini tournament: it opens for the class to join, then the coach starts it. */
export async function createClassSwiss(ctx: Ctx, input: { timeControl: string; rounds: number }) {
  requireManage(ctx);
  requireOpen(ctx);
  const t = await viaSwiss(() =>
    swiss.createClassTournament({
      classSessionId: ctx.session.id,
      name: `${ctx.batch.name} · Class tournament`,
      timeControl: input.timeControl,
      rounds: input.rounds,
      createdByUserId: ctx.viewer.userId,
    }),
  );
  await audit(ctx, "CLASS_TOURNAMENT_CREATED", { tournamentId: t.id, timeControl: input.timeControl, rounds: input.rounds });
  await bump(ctx.session.id);
  return t.id;
}

/** Students and the coach join from the classroom (under their tournament username). */
export async function joinClassSwiss(ctx: Ctx, tournamentId: string) {
  requireOpen(ctx);
  await ownSwiss(ctx, tournamentId);
  await viaSwiss(() => swiss.join(tournamentId, { id: ctx.viewer.userId, name: ctx.viewer.name, role: ctx.viewer.role }, { classMember: true }));
  await bump(ctx.session.id);
}

export async function startClassSwiss(ctx: Ctx, tournamentId: string) {
  requireManage(ctx);
  requireOpen(ctx);
  await ownSwiss(ctx, tournamentId);
  const players = await prisma.swissPlayer.count({ where: { tournamentId, withdrawn: false, disqualified: false } });
  if (players < 2) throw new ClassroomError("At least two players need to join first.");
  await viaSwiss(() => swiss.startNow(tournamentId));
  await audit(ctx, "CLASS_TOURNAMENT_STARTED", { tournamentId, players });
  await bump(ctx.session.id);
}

export async function cancelClassSwiss(ctx: Ctx, tournamentId: string) {
  requireManage(ctx);
  await ownSwiss(ctx, tournamentId);
  await viaSwiss(() => swiss.cancelTournament(tournamentId, "Stopped by the coach."));
  await bump(ctx.session.id);
}

export async function setClassSwissResult(ctx: Ctx, gameId: string, result: "1-0" | "0-1" | "1/2-1/2") {
  requireManage(ctx);
  const g = await prisma.swissGame.findFirst({ where: { id: gameId, tournament: { classSessionId: ctx.session.id } }, select: { id: true } });
  if (!g) throw new ClassroomError("Game not found in this class.");
  await viaSwiss(() => swiss.setResult(gameId, result));
  await bump(ctx.session.id);
}

export async function disqualifyClassSwiss(ctx: Ctx, playerId: string, disqualified: boolean) {
  requireManage(ctx);
  const p = await prisma.swissPlayer.findFirst({ where: { id: playerId, tournament: { classSessionId: ctx.session.id } }, select: { id: true } });
  if (!p) throw new ClassroomError("Player not found in this class.");
  await viaSwiss(() => swiss.setDisqualified(playerId, disqualified));
  await bump(ctx.session.id);
}

// ─── Class chat ─────────────────────────────────────────────────────────────

const lastChat = new Map<string, number>();

export async function sendChat(ctx: Ctx, text: string) {
  requireOpen(ctx);
  const clean = String(text ?? "").replace(/\s+/g, " ").trim().slice(0, 300);
  if (!clean) throw new ClassroomError("Type a message first.");
  if (!ctx.canManage) {
    const s = await prisma.classroomSession.findUnique({ where: { id: ctx.session.id }, select: { chatEnabled: true } });
    if (!s?.chatEnabled) throw new ClassroomError("Your coach has paused the chat.");
  }
  const key = `${ctx.session.id}:${ctx.viewer.userId}`;
  const last = lastChat.get(key) ?? 0;
  if (Date.now() - last < 1500) throw new ClassroomError("Slow down a little 🙂");
  lastChat.set(key, Date.now());
  await prisma.classChatMessage.create({
    data: { sessionId: ctx.session.id, userId: ctx.viewer.userId, name: ctx.viewer.name, role: ctx.canManage ? "COACH" : "STUDENT", text: clean },
  });
  await bump(ctx.session.id);
}

export async function deleteChat(ctx: Ctx, messageId: string) {
  requireManage(ctx);
  await prisma.classChatMessage.updateMany({ where: { id: messageId, sessionId: ctx.session.id }, data: { deletedAt: new Date() } });
  await audit(ctx, "CHAT_MESSAGE_REMOVED", { messageId });
  await bump(ctx.session.id);
}

export async function setChatEnabled(ctx: Ctx, enabled: boolean) {
  requireManage(ctx);
  await prisma.classroomSession.update({ where: { id: ctx.session.id }, data: { chatEnabled: Boolean(enabled) } });
  await audit(ctx, enabled ? "CHAT_ON" : "CHAT_OFF", {});
  await bump(ctx.session.id);
}

// ─── Assignment report (read-only) ──────────────────────────────────────────

/** Released assignments for this batch and how each student is doing (a student sees only their own). */
export async function assignmentReport(ctx: Ctx) {
  const me = ctx.canManage ? null : ctx.viewer.studentProfileId;
  if (!ctx.canManage && !me) throw new ClassroomError("Not available.");
  const [assignments, students] = await Promise.all([
    prisma.batchAssignment.findMany({
      where: { batchId: ctx.batch.id, releasedAt: { lte: new Date() } },
      orderBy: [{ releasedAt: "desc" }],
      take: 40,
      select: {
        id: true, releasedAt: true, dueDate: true, lectureNumber: true,
        resource: { select: { title: true, type: true, url: true } },
        studentStatuses: { where: me ? { studentProfileId: me } : {}, select: { studentProfileId: true, completionLevel: true } },
      },
    }),
    roster(ctx.batch.id),
  ]);
  const people = me ? students.filter((s) => s.studentProfileId === me) : students;
  const rows = people.map((s) => {
    let done = 0, half = 0, pending = 0;
    for (const a of assignments) {
      const st = a.studentStatuses.find((x) => x.studentProfileId === s.studentProfileId)?.completionLevel ?? "NOT_DONE";
      if (st === "FULLY_DONE") done++;
      else if (st === "HALF_DONE") half++;
      else pending++;
    }
    const total = assignments.length;
    return { studentProfileId: s.studentProfileId, name: s.name, done, half, pending, percent: total ? Math.round(((done + half / 2) / total) * 100) : 0 };
  });
  rows.sort((a, b) => b.percent - a.percent || a.name.localeCompare(b.name));
  return {
    total: assignments.length,
    assignments: assignments.map((a) => ({
      id: a.id,
      title: a.resource.title,
      type: a.resource.type,
      url: me ? a.resource.url : null,
      lectureNumber: a.lectureNumber,
      releasedAt: a.releasedAt?.toISOString() ?? null,
      dueDate: a.dueDate?.toISOString() ?? null,
      done: a.studentStatuses.filter((x) => x.completionLevel === "FULLY_DONE").length,
      half: a.studentStatuses.filter((x) => x.completionLevel === "HALF_DONE").length,
      mine: me ? (a.studentStatuses[0]?.completionLevel ?? "NOT_DONE") : null,
    })),
    students: rows,
    classAverage: rows.length ? Math.round(rows.reduce((n, r) => n + r.percent, 0) / rows.length) : 0,
  };
}

// ─── Mini tournament (Lichess) ──────────────────────────────────────────────

type TPlayer = { id: string; name: string; seed: number; isCoach: boolean; studentProfileId: string | null; lichessUsername: string };
type TGame = { id: string; round: number; board: number; whiteId: string; blackId: string | null; status: string; result: string | null };

export function tournamentStandings(players: TPlayer[], games: TGame[]) {
  const score = new Map(players.map((p) => [p.id, 0]));
  const opps = new Map(players.map((p) => [p.id, [] as string[]]));
  for (const g of games) {
    if (g.result === "bye") {
      score.set(g.whiteId, (score.get(g.whiteId) ?? 0) + 1);
      continue;
    }
    if (!g.blackId) continue;
    opps.get(g.whiteId)?.push(g.blackId);
    opps.get(g.blackId)?.push(g.whiteId);
    if (g.result === "1-0") score.set(g.whiteId, (score.get(g.whiteId) ?? 0) + 1);
    else if (g.result === "0-1") score.set(g.blackId, (score.get(g.blackId) ?? 0) + 1);
    else if (g.result === "1/2-1/2") {
      score.set(g.whiteId, (score.get(g.whiteId) ?? 0) + 0.5);
      score.set(g.blackId, (score.get(g.blackId) ?? 0) + 0.5);
    }
  }
  const rows = players.map((p) => ({
    playerId: p.id,
    name: p.name,
    isCoach: p.isCoach,
    studentProfileId: p.studentProfileId,
    score: score.get(p.id) ?? 0,
    buchholz: (opps.get(p.id) ?? []).reduce((s, o) => s + (score.get(o) ?? 0), 0),
    seed: p.seed,
  }));
  rows.sort((a, b) => b.score - a.score || b.buchholz - a.buchholz || a.seed - b.seed);
  return rows.map((r, i) => ({ ...r, rank: i + 1 }));
}

export async function createTournament(
  ctx: Ctx,
  input: { timeControl: string; rounds: number; studentProfileIds: string[]; coachPlays: boolean; coachLichess?: string },
) {
  requireManage(ctx);
  requireOpen(ctx);
  if (!TIME_CONTROLS[input.timeControl]) throw new ClassroomError("Pick 3+0, 3+2 or 5+0.");
  const rounds = Math.max(1, Math.min(3, Math.round(input.rounds)));
  const running = await prisma.classTournament.findFirst({ where: { sessionId: ctx.session.id, status: "RUNNING" }, select: { id: true } });
  if (running) throw new ClassroomError("Finish the current tournament first.");

  const all = await roster(ctx.batch.id);
  const chosen = all.filter((r) => input.studentProfileIds.includes(r.studentProfileId));
  const missing = chosen.filter((r) => !r.lichess);
  if (missing.length) throw new ClassroomError(`No Lichess username linked for: ${missing.map((m) => m.name).join(", ")}.`);
  const players: Omit<TPlayer, "id">[] = chosen.map((r, i) => ({
    name: r.name, seed: i + 1, isCoach: false, studentProfileId: r.studentProfileId, lichessUsername: r.lichess!,
  }));
  if (input.coachPlays) {
    let coachLichess = input.coachLichess?.trim() || "";
    if (!coachLichess && ctx.viewer.coachProfileId) {
      const c = await prisma.coachProfile.findUnique({ where: { id: ctx.viewer.coachProfileId }, select: { lichessId: true } });
      coachLichess = c?.lichessId?.trim() || "";
    }
    if (!/^[A-Za-z0-9_-]{2,30}$/.test(coachLichess)) throw new ClassroomError("Enter your Lichess username to play.");
    players.push({ name: `${ctx.viewer.name} (Coach)`, seed: players.length + 1, isCoach: true, studentProfileId: null, lichessUsername: coachLichess });
  }
  if (players.length < 2) throw new ClassroomError("Pick at least two players.");
  const usernames = players.map((p) => p.lichessUsername.toLowerCase());
  if (new Set(usernames).size !== usernames.length) throw new ClassroomError("Two players share the same Lichess username.");

  // Seed by Lichess-linked rating if known: stronger players first.
  const ratings = await prisma.studentProfile.findMany({
    where: { id: { in: chosen.map((c) => c.studentProfileId) } },
    select: { id: true, lichessRating: true, chessComRating: true },
  }).catch(() => [] as { id: string; lichessRating: number | null; chessComRating: number | null }[]);
  const rating = new Map(ratings.map((r) => [r.id, r.lichessRating ?? r.chessComRating ?? 0]));
  players.sort((a, b) => (b.studentProfileId ? rating.get(b.studentProfileId) ?? 0 : 0) - (a.studentProfileId ? rating.get(a.studentProfileId) ?? 0 : 0));
  players.forEach((p, i) => (p.seed = i + 1));

  const t = await prisma.classTournament.create({
    data: {
      sessionId: ctx.session.id,
      batchId: ctx.batch.id,
      timeControl: input.timeControl,
      rounds,
      coachPlays: input.coachPlays,
      createdByUserId: ctx.viewer.userId,
      players: { create: players },
    },
  });
  await audit(ctx, "TOURNAMENT_CREATED", { tournamentId: t.id, players: players.length, rounds, timeControl: input.timeControl });
  await startNextRound(ctx, t.id);
}

async function loadTournament(ctx: Ctx, tournamentId: string) {
  const t = await prisma.classTournament.findFirst({
    where: { id: tournamentId, sessionId: ctx.session.id },
    include: { players: true, games: true },
  });
  if (!t) throw new ClassroomError("Tournament not found.");
  return t;
}

const roundDone = (games: TGame[], round: number) =>
  games.filter((g) => g.round === round).every((g) => g.result !== null);

export async function startNextRound(ctx: Ctx, tournamentId: string) {
  requireManage(ctx);
  requireOpen(ctx);
  const t = await loadTournament(ctx, tournamentId);
  if (t.status !== "RUNNING") throw new ClassroomError("This tournament has finished.");
  if (t.currentRound >= t.rounds) throw new ClassroomError("All rounds have been played.");
  if (t.currentRound > 0 && !roundDone(t.games, t.currentRound)) throw new ClassroomError("Wait for every game in this round to finish (or enter results).");

  const standings = tournamentStandings(t.players, t.games);
  const played = new Set<string>();
  const color = new Map(t.players.map((p) => [p.id, { w: 0, b: 0, bye: false }]));
  for (const g of t.games) {
    if (!g.blackId) {
      color.get(g.whiteId)!.bye = true;
      continue;
    }
    played.add(g.whiteId < g.blackId ? `${g.whiteId}|${g.blackId}` : `${g.blackId}|${g.whiteId}`);
    color.get(g.whiteId)!.w++;
    color.get(g.blackId)!.b++;
  }
  const swiss: SwissPlayer[] = standings.map((s) => ({
    id: s.playerId,
    score: s.score,
    seed: s.seed,
    whites: color.get(s.playerId)!.w,
    blacks: color.get(s.playerId)!.b,
    hadBye: color.get(s.playerId)!.bye,
  }));
  // Round 1: top half v bottom half by seed.
  let pairs: { white: string; black: string | null }[];
  if (t.currentRound === 0) {
    const bySeed = [...t.players].sort((a, b) => a.seed - b.seed);
    const odd = bySeed.length % 2 === 1 ? bySeed.pop()! : null;
    const half = bySeed.length / 2;
    pairs = bySeed.slice(0, half).map((p, i) => (i % 2 === 0 ? { white: p.id, black: bySeed[i + half].id } : { white: bySeed[i + half].id, black: p.id }));
    if (odd) pairs.push({ white: odd.id, black: null });
  } else {
    pairs = swissPairings(swiss, played);
  }

  const round = t.currentRound + 1;
  const updated = await prisma.$transaction(async (tx) => {
    const res = await tx.classTournament.updateMany({ where: { id: t.id, currentRound: t.currentRound }, data: { currentRound: round } });
    if (res.count === 0) throw new ClassroomError("The next round has already started.");
    return Promise.all(
      pairs.map((p, i) =>
        tx.classTournamentGame.create({
          data: {
            tournamentId: t.id,
            round,
            board: i + 1,
            whiteId: p.white,
            blackId: p.black,
            status: p.black ? "ERROR" : "BYE",
            result: p.black ? null : "bye",
            error: p.black ? "Creating the game on Lichess…" : null,
            finishedAt: p.black ? null : new Date(),
          },
        }),
      ),
    );
  });
  await bump(ctx.session.id);
  // Create the Lichess games one by one (Lichess asks for one request at a time).
  for (const g of updated) if (g.blackId) await createLichessGame(t, g.id);
  await audit(ctx, "TOURNAMENT_ROUND_STARTED", { tournamentId: t.id, round });
  await bump(ctx.session.id);
}

async function createLichessGame(t: { id: string; timeControl: string; players: TPlayer[] }, gameId: string) {
  const g = await prisma.classTournamentGame.findUnique({ where: { id: gameId } });
  if (!g || !g.blackId) return;
  const white = t.players.find((p) => p.id === g.whiteId)!;
  const black = t.players.find((p) => p.id === g.blackId)!;
  const tc = TIME_CONTROLS[t.timeControl] ?? TIME_CONTROLS["3+2"];
  try {
    const created = await createClassGame({
      white: white.lichessUsername,
      black: black.lichessUsername,
      limitSec: tc.limitSec,
      incrementSec: tc.incrementSec,
      name: `SMC Class R${g.round} B${g.board}`,
    });
    await prisma.classTournamentGame.update({
      where: { id: g.id },
      data: { status: "CREATED", lichessGameId: created.id, url: created.url, urlWhite: created.urlWhite, urlBlack: created.urlBlack, error: null },
    });
  } catch (e) {
    await prisma.classTournamentGame.update({
      where: { id: g.id },
      data: { status: "ERROR", error: e instanceof LichessUnavailable ? e.message : "Could not create the Lichess game." },
    });
  }
}

export async function retryGame(ctx: Ctx, gameId: string) {
  requireManage(ctx);
  requireOpen(ctx);
  const g = await prisma.classTournamentGame.findUnique({ where: { id: gameId }, include: { tournament: { include: { players: true } } } });
  if (!g || g.tournament.sessionId !== ctx.session.id) throw new ClassroomError("Game not found.");
  if (g.result) throw new ClassroomError("This game already has a result.");
  await createLichessGame(g.tournament, g.id);
  await bump(ctx.session.id);
}

export async function setGameResult(ctx: Ctx, gameId: string, result: string) {
  requireManage(ctx);
  requireOpen(ctx);
  if (!["1-0", "0-1", "1/2-1/2"].includes(result)) throw new ClassroomError("Pick a result.");
  const g = await prisma.classTournamentGame.findUnique({ where: { id: gameId }, include: { tournament: true } });
  if (!g || g.tournament.sessionId !== ctx.session.id || !g.blackId) throw new ClassroomError("Game not found.");
  await prisma.classTournamentGame.update({
    where: { id: g.id },
    data: { result, status: "FINISHED", manual: true, finishedAt: new Date(), error: null },
  });
  await audit(ctx, "GAME_RESULT_MANUAL", { gameId, result, previous: g.result });
  await bump(ctx.session.id);
}

const lastSync = new Map<string, number>();

/** Reads results back from Lichess for unfinished games of the current round. */
export async function syncTournament(ctx: Ctx, tournamentId: string): Promise<{ checked: number; error?: string }> {
  const t = await loadTournament(ctx, tournamentId);
  if (t.status !== "RUNNING") return { checked: 0 };
  const now = Date.now();
  if (now - (lastSync.get(t.id) ?? 0) < 8_000) return { checked: 0 };
  lastSync.set(t.id, now);

  const open = t.games.filter((g) => g.round === t.currentRound && !g.result && g.lichessGameId);
  let changed = false;
  let error: string | undefined;
  for (const g of open) {
    try {
      const out = await fetchGameOutcome(g.lichessGameId!);
      if (out.state === "finished") {
        await prisma.classTournamentGame.update({
          where: { id: g.id },
          data: { status: "FINISHED", result: out.result, pgn: out.pgn, syncedAt: new Date(), finishedAt: new Date(), error: null },
        });
        changed = true;
      } else if (out.state === "aborted") {
        if (g.status !== "ABORTED") changed = true;
        await prisma.classTournamentGame.update({ where: { id: g.id }, data: { status: "ABORTED", error: out.reason, syncedAt: new Date() } });
      } else {
        const status = out.state === "playing" ? "STARTED" : "CREATED";
        if (g.status !== status) changed = true;
        await prisma.classTournamentGame.update({ where: { id: g.id }, data: { status, syncedAt: new Date() } });
      }
    } catch (e) {
      error = e instanceof LichessUnavailable ? e.message : "Could not reach Lichess.";
      break;
    }
  }
  if (changed) await bump(ctx.session.id);
  return { checked: open.length, error };
}

export async function finishTournament(ctx: Ctx, tournamentId: string) {
  requireManage(ctx);
  const t = await loadTournament(ctx, tournamentId);
  if (t.status === "FINISHED") return;
  if (!roundDone(t.games, t.currentRound)) throw new ClassroomError("Some games in this round have no result yet.");
  await prisma.classTournament.update({ where: { id: t.id }, data: { status: "FINISHED", finishedAt: new Date() } });
  await audit(ctx, "TOURNAMENT_FINISHED", { tournamentId: t.id });
  await bump(ctx.session.id);
}

// ─── Puzzle Racer / Puzzle Royale ───────────────────────────────────────────

export const PUZZLE_THEMES = [
  "mateIn1", "mateIn2", "mateIn3", "fork", "pin", "skewer", "discoveredAttack", "doubleCheck", "hangingPiece",
  "trappedPiece", "sacrifice", "deflection", "attraction", "backRankMate", "endgame", "middlegame", "opening",
  "promotion", "advancedPawn", "defensiveMove", "quietMove", "zugzwang",
];

export async function createChallenge(
  ctx: Ctx,
  input: { mode: "RACER" | "ROYALE"; theme: string | null; level: string; count: number; timeLimitSec: number; rounds: number; coachPlays?: boolean },
) {
  requireManage(ctx);
  requireOpen(ctx);
  const running = await prisma.classPuzzleChallenge.findFirst({ where: { sessionId: ctx.session.id, status: "RUNNING" }, select: { id: true } });
  if (running) throw new ClassroomError("End the current puzzle challenge first.");
  const settings = await getPuzzleSettings();
  const level = settings.levels.find((l) => l.key === input.level);
  if (!level) throw new ClassroomError("Pick a level.");
  const theme = input.theme && PUZZLE_THEMES.includes(input.theme) ? input.theme : null;
  const count = Math.max(3, Math.min(20, Math.round(input.count)));
  const timeLimitSec = Math.max(60, Math.min(20 * 60, Math.round(input.timeLimitSec)));
  const rounds = input.mode === "ROYALE" ? Math.max(2, Math.min(5, Math.round(input.rounds))) : 1;

  let participants: string[] = [];
  if (input.mode === "ROYALE") {
    const present = await prisma.classroomPresence.findMany({
      where: { sessionId: ctx.session.id, role: "STUDENT", lastSeenAt: { gte: new Date(Date.now() - PRESENT_MS) }, studentProfileId: { not: null } },
      select: { studentProfileId: true },
    });
    participants = present.map((p) => p.studentProfileId!);
    // The coach can race too (handy with an odd number of students).
    if (input.coachPlays) participants.push(COACH_KEY + ctx.viewer.userId);
    if (participants.length < 2) throw new ClassroomError("Puzzle Royale needs at least two students in the classroom.");
  }

  const need = count * rounds;
  const rows = theme
    ? await prisma.$queryRaw<{ id: string }[]>`
        SELECT id FROM puzzles WHERE "isActive" AND rating BETWEEN ${level.minRating} AND ${level.maxRating} AND ${theme} = ANY(themes)
        ORDER BY random() LIMIT ${need}`
    : await prisma.$queryRaw<{ id: string }[]>`
        SELECT id FROM puzzles WHERE "isActive" AND rating BETWEEN ${level.minRating} AND ${level.maxRating}
        ORDER BY random() LIMIT ${need}`;
  if (rows.length < need) {
    throw new ClassroomError(`Only ${rows.length} ${level.label}${theme ? ` ${themeLabel(theme)}` : ""} puzzles are available — pick fewer or another theme.`);
  }

  const now = new Date();
  const c = await prisma.classPuzzleChallenge.create({
    data: {
      sessionId: ctx.session.id,
      batchId: ctx.batch.id,
      mode: input.mode,
      theme,
      level: level.key,
      puzzleCount: count,
      timeLimitSec,
      rounds,
      puzzleIds: rows.map((r) => r.id),
      participants,
      pairings: input.mode === "ROYALE" ? royalePairings(participants, [], 1, []) : [],
      roundStartedAt: now,
      roundEndsAt: new Date(now.getTime() + timeLimitSec * 1000),
      createdByUserId: ctx.viewer.userId,
    },
  });
  await audit(ctx, "PUZZLE_CHALLENGE_STARTED", { challengeId: c.id, mode: input.mode, count, rounds, theme, level: level.key });
  await bump(ctx.session.id);
}

type Pairing = { round: number; a: string; b: string | null };
type EntryRow = { studentProfileId: string; round: number; solved: number; attempted: number; index: number; startedAt: Date; finishedAt: Date | null };

function royalePairings(participants: string[], entries: EntryRow[], round: number, prev: Pairing[]): Pairing[] {
  const standings = royaleStandings(participants, prev, entries, Infinity);
  const played = new Set(prev.filter((p) => p.b).map((p) => (p.a < p.b! ? `${p.a}|${p.b}` : `${p.b}|${p.a}`)));
  const byes = new Set(prev.filter((p) => !p.b).map((p) => p.a));
  const swiss: SwissPlayer[] = standings.map((s, i) => ({ id: s.studentProfileId, score: s.points, seed: i + 1, whites: 0, blacks: 0, hadBye: byes.has(s.studentProfileId) }));
  return [...prev, ...swissPairings(swiss, played).map((p) => ({ round, a: p.white, b: p.black }))];
}

/** Who did better in one round: more solved, then the faster finish. 1 / 0.5 / 0 for `a`. */
function roundScore(a: EntryRow | undefined, b: EntryRow | undefined): number {
  const sa = a?.solved ?? 0;
  const sb = b?.solved ?? 0;
  if (sa !== sb) return sa > sb ? 1 : 0;
  const ta = a?.finishedAt ? a.finishedAt.getTime() - a.startedAt.getTime() : Infinity;
  const tb = b?.finishedAt ? b.finishedAt.getTime() - b.startedAt.getTime() : Infinity;
  if (Math.abs(ta - tb) < 1000 || (ta === Infinity && tb === Infinity)) return 0.5;
  return ta < tb ? 1 : 0;
}

/** Royale standings using only rounds up to `uptoRound` that are over. */
function royaleStandings(participants: string[], pairings: Pairing[], entries: EntryRow[], uptoRound: number) {
  const pts = new Map(participants.map((p) => [p, 0]));
  const solved = new Map(participants.map((p) => [p, 0]));
  const get = (sid: string, r: number) => entries.find((e) => e.studentProfileId === sid && e.round === r);
  for (const e of entries) if (e.round <= uptoRound) solved.set(e.studentProfileId, (solved.get(e.studentProfileId) ?? 0) + e.solved);
  for (const p of pairings) {
    if (p.round > uptoRound) continue;
    if (!p.b) {
      pts.set(p.a, (pts.get(p.a) ?? 0) + 1);
      continue;
    }
    const s = roundScore(get(p.a, p.round), get(p.b, p.round));
    pts.set(p.a, (pts.get(p.a) ?? 0) + s);
    pts.set(p.b, (pts.get(p.b) ?? 0) + (1 - s));
  }
  return participants
    .map((sid) => ({ studentProfileId: sid, points: pts.get(sid) ?? 0, solved: solved.get(sid) ?? 0 }))
    .sort((a, b) => b.points - a.points || b.solved - a.solved);
}

export async function nextRoyaleRound(ctx: Ctx, challengeId: string) {
  requireManage(ctx);
  requireOpen(ctx);
  const c = await prisma.classPuzzleChallenge.findFirst({ where: { id: challengeId, sessionId: ctx.session.id }, include: { entries: true } });
  if (!c || c.mode !== "ROYALE" || c.status !== "RUNNING") throw new ClassroomError("No Puzzle Royale is running.");
  if (c.currentRound >= c.rounds) throw new ClassroomError("That was the last round — end the challenge.");
  const round = c.currentRound + 1;
  const now = new Date();
  const pairings = royalePairings(c.participants, c.entries, round, c.pairings as Pairing[]);
  const res = await prisma.classPuzzleChallenge.updateMany({
    where: { id: c.id, currentRound: c.currentRound },
    data: { currentRound: round, roundStartedAt: now, roundEndsAt: new Date(now.getTime() + c.timeLimitSec * 1000), pairings },
  });
  if (res.count === 0) throw new ClassroomError("The next round has already started.");
  await bump(ctx.session.id);
}

export async function endChallenge(ctx: Ctx, challengeId: string) {
  requireManage(ctx);
  const c = await prisma.classPuzzleChallenge.findFirst({ where: { id: challengeId, sessionId: ctx.session.id } });
  if (!c) throw new ClassroomError("Challenge not found.");
  if (c.status === "FINISHED") return;
  const now = new Date();
  await prisma.classPuzzleChallenge.update({
    where: { id: c.id },
    data: { status: "FINISHED", finishedAt: now, roundEndsAt: c.roundEndsAt > now ? now : c.roundEndsAt },
  });
  await audit(ctx, "PUZZLE_CHALLENGE_ENDED", { challengeId: c.id });
  await bump(ctx.session.id);
}

const GRACE_MS = 2000;

export async function challengeMove(ctx: Ctx, challengeId: string, index: number, ply: number, uci: string) {
  requireOpen(ctx);
  const studentProfileId = playerKey(ctx);
  if (!studentProfileId) throw new ClassroomError("Only students and the coach can play.");
  const isCoach = studentProfileId.startsWith(COACH_KEY);
  const puzzleSettings = await getPuzzleSettings();
  const out = await prisma.$transaction(async (tx) => {
    const c = await tx.classPuzzleChallenge.findFirst({ where: { id: challengeId, sessionId: ctx.session.id } });
    if (!c) throw new ClassroomError("Challenge not found.");
    if (c.status !== "RUNNING" || Date.now() > c.roundEndsAt.getTime() + GRACE_MS) return { result: "over" as const };
    if (c.mode === "ROYALE" && !c.participants.includes(studentProfileId)) throw new ClassroomError("You joined after this Puzzle Royale started.");
    const round = c.currentRound;
    await tx.classPuzzleEntry.upsert({
      where: { challengeId_studentProfileId_round: { challengeId, studentProfileId, round } },
      create: { challengeId, studentProfileId, round, startedAt: c.roundStartedAt },
      update: {},
    });
    const [entry] = await tx.$queryRaw<{ id: string; index: number; movesPlayed: number; finishedAt: Date | null }[]>`
      SELECT id, "index", "movesPlayed", "finishedAt" FROM class_puzzle_entries
      WHERE "challengeId" = ${challengeId} AND "studentProfileId" = ${studentProfileId} AND round = ${round} FOR UPDATE`;
    if (entry.finishedAt) return { result: "finished" as const };
    // A stale screen (double tap, two tabs): ignore without penalty.
    if (entry.index !== index || entry.movesPlayed !== ply) return { result: "stale" as const };
    const puzzleId = c.puzzleIds[(round - 1) * c.puzzleCount + entry.index];
    const puzzle = await tx.puzzle.findUniqueOrThrow({ where: { id: puzzleId }, select: { fen: true, moves: true } });
    const check = checkPuzzleMove(puzzle.fen, puzzle.moves.split(" "), entry.movesPlayed, uci);
    const last = entry.index + 1 >= c.puzzleCount;
    if (check.result === "correct" && !check.done) {
      await tx.classPuzzleEntry.update({ where: { id: entry.id }, data: { movesPlayed: { increment: 1 } } });
      return { result: "correct" as const, reply: check.reply };
    }
    const solved = check.result === "correct";
    // Counts on the SMC puzzle leaderboard too, by the same rules as the Puzzles page.
    await recordClassroomPuzzle(tx, puzzleSettings, {
      studentProfileId: isCoach ? null : studentProfileId,
      userId: ctx.viewer.userId,
      puzzleId,
      levelKey: c.level,
      solved,
      movesPlayed: solved ? entry.movesPlayed + 1 : entry.movesPlayed,
      wrongMove: solved ? null : uci,
    });
    await tx.classPuzzleEntry.update({
      where: { id: entry.id },
      data: {
        index: { increment: 1 },
        movesPlayed: 0,
        attempted: { increment: 1 },
        solved: { increment: solved ? 1 : 0 },
        finishedAt: last ? new Date() : null,
      },
    });
    return { result: solved ? ("solved" as const) : ("wrong" as const), solution: solved ? null : puzzle.moves.split(" ")[1 + 2 * entry.movesPlayed] };
  });
  if (out.result === "solved" || out.result === "wrong") {
    if (!isCoach) void refreshLeaderboardSoon();
    await bump(ctx.session.id);
  }
  return out;
}

// ─── Stars, reset, settings ─────────────────────────────────────────────────

export async function awardStars(ctx: Ctx, input: { studentProfileId: string; count: number; reason: string }) {
  requireManage(ctx);
  requireOpen(ctx);
  const settings = await getClassroomSettings();
  if (ctx.viewer.role === "TEACHER" && !settings.coachesCanAwardStars) throw new ClassroomError("Star awards are turned off by the admin.");
  const count = Math.round(Number(input.count));
  if (!Number.isFinite(count) || count < 1 || count > 5) throw new ClassroomError("Award between 1 and 5 stars.");
  const reason = input.reason?.trim();
  if (!reason || reason.length < 3) throw new ClassroomError("Add a short reason.");
  const inBatch = await prisma.batchStudent.findUnique({
    where: { batchId_studentProfileId: { batchId: ctx.batch.id, studentProfileId: input.studentProfileId } },
    select: { id: true },
  });
  if (!inBatch) throw new ClassroomError("That student is not in this batch.");
  await prisma.classStar.create({
    data: { batchId: ctx.batch.id, sessionId: ctx.session.id, studentProfileId: input.studentProfileId, count, reason: reason.slice(0, 200), awardedByUserId: ctx.viewer.userId },
  });
  await audit(ctx, "STARS_AWARDED", { studentProfileId: input.studentProfileId, count, reason: reason.slice(0, 200) });
  await bump(ctx.session.id);
}

export async function resetBatchScores(ctx: Ctx) {
  requireManage(ctx);
  const settings = await getClassroomSettings();
  if (ctx.viewer.role === "TEACHER" && !settings.coachesCanResetScores) throw new ClassroomError("Score resets are turned off by the admin.");
  await prisma.classScoreReset.create({ data: { batchId: ctx.batch.id, byUserId: ctx.viewer.userId } });
  await audit(ctx, "SCORES_RESET", {});
  await bump(ctx.session.id);
}

export async function endClass(ctx: Ctx) {
  requireManage(ctx);
  requireOpen(ctx);
  if (!isClassPast(ctx.instance.date, ctx.instance.endTime)) {
    throw new ClassroomError("The classroom stays open until the class time is over.");
  }
  await prisma.$transaction([
    prisma.livePosition.updateMany({ where: { sessionId: ctx.session.id, status: "LIVE" }, data: { status: "CLOSED", closedAt: new Date() } }),
    prisma.classPuzzleChallenge.updateMany({ where: { sessionId: ctx.session.id, status: "RUNNING" }, data: { status: "FINISHED", finishedAt: new Date() } }),
    prisma.classroomSession.update({ where: { id: ctx.session.id }, data: { status: "ENDED", endedAt: new Date() } }),
  ]);
  await audit(ctx, "CLASS_ENDED", {});
  await bump(ctx.session.id);
}

// ─── Live class for the "Rejoin classroom" bar ──────────────────────────────

export type LiveClassLink = { classInstanceId: string; batchName: string; startTime: string; endTime: string; meetLink: string | null };

/**
 * Today’s classes that are on right now (from 10 minutes before the start to
 * the end time) for this coach or student, whatever their attendance status,
 * so the way back into the classroom never disappears during the class.
 */
export async function liveClassesFor(viewer: Viewer): Promise<LiveClassLink[]> {
  if (viewer.role === "ADMIN") return [];
  if (viewer.role === "TEACHER" && !viewer.coachProfileId) return [];
  if (viewer.role === "STUDENT" && !viewer.studentProfileId) return [];
  const settings = await getClassroomSettings();
  if (!settings.enabled) return [];
  const { today, tomorrow } = getISTDayBounds();
  const who: Prisma.ClassInstanceWhereInput =
    viewer.role === "TEACHER"
      ? { OR: [{ coachProfileId: viewer.coachProfileId }, { coachProfileId: null, batch: { coachProfileId: viewer.coachProfileId } }] }
      : { batch: { students: { some: { studentProfileId: viewer.studentProfileId! } } } };
  const rows = await prisma.classInstance.findMany({
    where: { AND: [{ date: { gte: today, lt: tomorrow }, status: { not: "CANCELLED" }, batch: { isActive: true } }, who] },
    select: { id: true, date: true, startTime: true, endTime: true, meetLinkOverride: true, batch: { select: { name: true, meetLink: true } } },
    orderBy: { startTime: "asc" },
  });
  return rows
    .filter((r) => isClassLive(r.date, r.startTime, r.endTime))
    .map((r) => ({ classInstanceId: r.id, batchName: r.batch.name, startTime: r.startTime, endTime: r.endTime, meetLink: r.meetLinkOverride || r.batch.meetLink || null }));
}

// ─── Leaderboard ────────────────────────────────────────────────────────────

export type BoardRow = {
  studentProfileId: string;
  name: string;
  live: number;
  tournament: number;
  puzzles: number;
  total: number;
  stars: number;
  rank: number;
};

async function scores(batchId: string, filter: { sessionId?: string; since?: Date | null }, students: RosterRow[]): Promise<BoardRow[]> {
  const sessionWhere = filter.sessionId ? { id: filter.sessionId } : { batchId };
  const since = filter.since ?? undefined;
  const [live, tournaments, challenges, stars, swissGames] = await Promise.all([
    prisma.liveAnswer.groupBy({
      by: ["studentProfileId"],
      where: { position: { session: sessionWhere }, ...(since ? { submittedAt: { gt: since } } : {}) },
      _sum: { points: true },
    }),
    prisma.classTournament.findMany({
      where: { session: sessionWhere, ...(since ? { createdAt: { gt: since } } : {}) },
      include: { players: true, games: true },
    }),
    prisma.classPuzzleChallenge.findMany({
      where: { session: sessionWhere, ...(since ? { createdAt: { gt: since } } : {}) },
      include: { entries: true },
    }),
    prisma.classStar.groupBy({
      by: ["studentProfileId"],
      where: filter.sessionId ? { sessionId: filter.sessionId } : { batchId },
      _sum: { count: true },
    }),
    // Class tournaments played on the SMC board.
    prisma.swissTournament.findMany({
      where: { classSession: sessionWhere, status: { in: ["RUNNING", "FINISHED"] }, ...(since ? { createdAt: { gt: since } } : {}) },
      select: { players: { select: { id: true, studentProfileId: true, disqualified: true } }, games: { select: { whiteId: true, blackId: true, result: true } } },
    }),
  ]);

  const row = new Map<string, BoardRow>(
    students.map((s) => [s.studentProfileId, { studentProfileId: s.studentProfileId, name: s.name, live: 0, tournament: 0, puzzles: 0, total: 0, stars: 0, rank: 0 }]),
  );
  for (const l of live) {
    const r = row.get(l.studentProfileId);
    if (r) r.live += l._sum.points ?? 0;
  }
  for (const t of tournaments) {
    for (const s of tournamentStandings(t.players, t.games)) {
      const r = s.studentProfileId ? row.get(s.studentProfileId) : undefined;
      if (r) r.tournament += s.score * CLASS_POINTS.tournamentPerPoint;
    }
  }
  for (const t of swissGames) {
    const score = new Map<string, number>();
    const add = (id: string | null, n: number) => id && score.set(id, (score.get(id) ?? 0) + n);
    for (const g of t.games) {
      if (g.result === "1-0" || g.result === "bye") add(g.whiteId, 1);
      else if (g.result === "0-1") add(g.blackId, 1);
      else if (g.result === "1/2-1/2") {
        add(g.whiteId, 0.5);
        add(g.blackId, 0.5);
      }
      else if (g.result === "half") add(g.whiteId, 0.5);
    }
    for (const p of t.players) {
      const r = p.studentProfileId && !p.disqualified ? row.get(p.studentProfileId) : undefined;
      if (r) r.tournament += (score.get(p.id) ?? 0) * CLASS_POINTS.tournamentPerPoint;
    }
  }
  for (const c of challenges) {
    if (c.mode === "RACER") {
      for (const e of c.entries) {
        const r = row.get(e.studentProfileId);
        if (r) r.puzzles += e.solved * CLASS_POINTS.racerPerSolve;
      }
    } else {
      const upto = c.status === "FINISHED" ? c.rounds : c.currentRound - 1;
      for (const s of royaleStandings(c.participants, c.pairings as Pairing[], c.entries, upto)) {
        const r = row.get(s.studentProfileId);
        if (r) r.puzzles += s.points * CLASS_POINTS.royalePerPoint;
      }
    }
  }
  for (const s of stars) {
    const r = row.get(s.studentProfileId);
    if (r) r.stars += s._sum.count ?? 0;
  }
  const rows = [...row.values()].map((r) => ({ ...r, total: r.live + r.tournament + r.puzzles }));
  rows.sort((a, b) => b.total - a.total || b.stars - a.stars || a.name.localeCompare(b.name));
  let rank = 0;
  rows.forEach((r, i) => {
    if (i === 0 || r.total !== rows[i - 1].total || r.stars !== rows[i - 1].stars) rank = i + 1;
    r.rank = rank;
  });
  return rows;
}

// ─── State for one screen ───────────────────────────────────────────────────

/**
 * Everything that is the same for every screen in this classroom. With 30
 * students, one change makes every screen refetch at once, so this part is
 * built once per change (and at most every few seconds) and shared; each
 * screen then only adds its own bits.
 */
async function loadSharedUncached(ctx: Ctx) {
  const [students, presence, position, positionsCount, tournament, challenge, lastReset, recentStars, puzzleSettings, chat] = await Promise.all([
    roster(ctx.batch.id),
    prisma.classroomPresence.findMany({ where: { sessionId: ctx.session.id, lastSeenAt: { gte: new Date(Date.now() - PRESENT_MS) } }, select: { userId: true, role: true } }),
    prisma.livePosition.findFirst({ where: { sessionId: ctx.session.id }, orderBy: { seq: "desc" }, include: { submissions: { orderBy: { submittedAt: "asc" } } } }),
    prisma.livePosition.count({ where: { sessionId: ctx.session.id } }),
    prisma.classTournament.findFirst({ where: { sessionId: ctx.session.id }, orderBy: { createdAt: "desc" }, include: { players: true, games: { orderBy: [{ round: "asc" }, { board: "asc" }] } } }),
    prisma.classPuzzleChallenge.findFirst({ where: { sessionId: ctx.session.id }, orderBy: { createdAt: "desc" }, include: { entries: true } }),
    prisma.classScoreReset.findFirst({ where: { batchId: ctx.batch.id }, orderBy: { createdAt: "desc" }, select: { createdAt: true } }),
    prisma.classStar.findMany({ where: { sessionId: ctx.session.id }, orderBy: { createdAt: "desc" }, take: 30 }),
    getPuzzleSettings(),
    prisma.classChatMessage.findMany({ where: { sessionId: ctx.session.id, deletedAt: null }, orderBy: { createdAt: "desc" }, take: 60 }),
  ]);
  const nameOf = new Map(students.map((s) => [s.studentProfileId, s.name]));
  const presentUsers = new Set(presence.map((p) => p.userId));

  // Finish a challenge whose time ran out (racer, or the last Royale round).
  // Close a puzzle whose timer ran out.
  if (position && position.status === "LIVE" && timeIsUp(position)) {
    await prisma.livePosition.updateMany({ where: { id: position.id, status: "LIVE" }, data: { status: "CLOSED", closedAt: position.endsAt } });
    position.status = "CLOSED";
    position.closedAt = position.endsAt;
  }

  let ch = challenge;
  if (ch && ch.status === "RUNNING" && Date.now() > ch.roundEndsAt.getTime() + GRACE_MS && (ch.mode === "RACER" || ch.currentRound >= ch.rounds)) {
    await prisma.classPuzzleChallenge.updateMany({ where: { id: ch.id, status: "RUNNING" }, data: { status: "FINISHED", finishedAt: new Date() } });
    ch = { ...ch, status: "FINISHED", finishedAt: new Date() };
  }

  const [sessionBoard, batchBoard] = await Promise.all([
    scores(ctx.batch.id, { sessionId: ctx.session.id }, students),
    scores(ctx.batch.id, { since: lastReset?.createdAt ?? null }, students),
  ]);


  return { students, presence, position, positionsCount, tournament, ch, lastReset, recentStars, puzzleSettings, sessionBoard, batchBoard, nameOf, presentUsers, chat };
}

type Shared = Awaited<ReturnType<typeof loadSharedUncached>>;
const gs = globalThis as unknown as { __smcClassroomShared?: Map<string, { version: number; at: number; data: Promise<Shared> }> };
const sharedCache = (gs.__smcClassroomShared ??= new Map());
const SHARED_TTL_MS = 3000;

function loadShared(ctx: Ctx): Promise<Shared> {
  const key = ctx.session.id;
  const hit = sharedCache.get(key);
  if (hit && hit.version === ctx.session.version && Date.now() - hit.at < SHARED_TTL_MS) return hit.data;
  const data = loadSharedUncached(ctx);
  sharedCache.set(key, { version: ctx.session.version, at: Date.now(), data });
  data.catch(() => sharedCache.delete(key));
  for (const [k, v] of sharedCache) if (Date.now() - v.at > 60_000) sharedCache.delete(k);
  return data;
}

export async function getClassroomState(ctx: Ctx) {
  const me = ctx.viewer.studentProfileId;
  const manage = ctx.canManage;
  const { students, position, positionsCount, tournament, ch, lastReset, recentStars, puzzleSettings, sessionBoard, batchBoard, nameOf, presentUsers, chat } =
    await loadShared(ctx);

  // Live Board
  let live = null;
  if (position) {
    const mine = me ? position.submissions.find((s) => s.studentProfileId === me) : undefined;
    const showAnswers = manage || position.solutionShown;
    const answered = position.submissions.filter((s) => s.attempts > 0);
    const hintVisible = manage || position.hintShown || Boolean(mine?.hintUsed);
    live = {
      id: position.id,
      seq: position.seq,
      fen: position.fen,
      orientation: position.orientation as "white" | "black",
      status: position.status,
      theme: position.theme,
      timeLimitSec: position.timeLimitSec,
      endsAt: position.endsAt?.toISOString() ?? null,
      hint: hintVisible ? position.hint : null,
      hasHint: Boolean(position.hint),
      hintShown: position.hintShown,
      solutionShown: position.solutionShown,
      points: { correct: position.pointsCorrect, firstBonus: position.pointsFirstBonus, wrong: position.pointsWrong, hint: position.pointsHint },
      answers: showAnswers
        ? (position.answers as string[][]).map((line) => ({ line, san: playLine(position.fen, line)?.sans.join(" ") ?? line.join(" ") }))
        : null,
      submittedCount: answered.length,
      correctCount: manage || position.solutionShown ? answered.filter((s) => s.correct).length : null,
      mine: mine
        ? {
            san: mine.san,
            correct: mine.correct,
            points: mine.points,
            firstCorrect: mine.firstCorrect,
            attempts: mine.attempts,
            hintUsed: mine.hintUsed,
            nextPoints: mine.correct ? null : nextTryPoints(position, mine.attempts, mine.hintUsed),
          }
        : null,
      submissions: manage
        ? answered.map((s) => ({
            name: nameOf.get(s.studentProfileId) ?? "Student",
            san: s.san,
            correct: s.correct,
            points: s.points,
            firstCorrect: s.firstCorrect,
            attempts: s.attempts,
            hintUsed: s.hintUsed,
            at: s.submittedAt.toISOString(),
          }))
        : null,
    };
  }

  const chatMessages = [...chat].reverse().map((m) => ({
    id: m.id,
    name: m.name,
    role: m.role as "COACH" | "STUDENT",
    text: m.text,
    at: m.createdAt.toISOString(),
    mine: m.userId === ctx.viewer.userId,
  }));

  // Tournament
  let tourney = null;
  if (tournament) {
    const standings = tournamentStandings(tournament.players, tournament.games);
    const byId = new Map(tournament.players.map((p) => [p.id, p]));
    const myPlayer = tournament.players.find((p) => p.studentProfileId && p.studentProfileId === me);
    tourney = {
      id: tournament.id,
      status: tournament.status,
      timeControl: tournament.timeControl,
      rounds: tournament.rounds,
      currentRound: tournament.currentRound,
      roundComplete: roundDone(tournament.games, tournament.currentRound),
      myPlayerId: myPlayer?.id ?? null,
      players: tournament.players.map((p) => ({ id: p.id, name: p.name, lichess: p.lichessUsername, isCoach: p.isCoach })),
      standings: standings.map((s) => ({ rank: s.rank, playerId: s.playerId, name: s.name, score: s.score, buchholz: s.buchholz, isCoach: s.isCoach })),
      games: tournament.games.map((g) => {
        const white = byId.get(g.whiteId);
        const black = g.blackId ? byId.get(g.blackId) : null;
        const mineWhite = myPlayer && g.whiteId === myPlayer.id;
        const mineBlack = myPlayer && g.blackId === myPlayer.id;
        return {
          id: g.id,
          round: g.round,
          board: g.board,
          white: white?.name ?? "?",
          whiteLichess: white?.lichessUsername ?? "",
          black: black?.name ?? null,
          blackLichess: black?.lichessUsername ?? null,
          status: g.status,
          result: g.result,
          manual: g.manual,
          error: manage ? g.error : g.status === "ERROR" ? "Waiting for the coach to set up this game." : null,
          lichessGameId: g.lichessGameId,
          /** Each player gets the link for their own colour; the coach sees both. */
          playUrl: mineWhite ? g.urlWhite : mineBlack ? g.urlBlack : null,
          urlWhite: manage ? g.urlWhite : null,
          urlBlack: manage ? g.urlBlack : null,
          watchUrl: g.url,
          mine: Boolean(mineWhite || mineBlack),
          hasPgn: Boolean(g.pgn),
        };
      }),
    };
  }

  // Puzzle challenge
  let puzzles = null;
  if (ch) {
    const me = playerKey(ctx);
    // Coaches who joined in: show their names (and mark them as the coach).
    const coachIds = [...new Set([...ch.participants, ...ch.entries.map((e) => e.studentProfileId)].filter((k) => k.startsWith(COACH_KEY)))];
    if (coachIds.length) {
      const users = await prisma.user.findMany({ where: { id: { in: coachIds.map((k) => k.slice(COACH_KEY.length)) } }, select: { id: true, name: true } });
      for (const u of users) nameOf.set(COACH_KEY + u.id, `${u.name} (Coach)`);
    }
    const levelLabel = puzzleSettings.levels.find((l) => l.key === ch.level)?.label ?? ch.level;
    const round = ch.currentRound;
    const roundEntries = ch.entries.filter((e) => e.round === round);
    const ranking = roundEntries
      .map((e) => ({
        studentProfileId: e.studentProfileId,
        name: nameOf.get(e.studentProfileId) ?? "Student",
        solved: e.solved,
        attempted: e.attempted,
        accuracy: ch.puzzleCount ? e.solved / ch.puzzleCount : 0,
        timeMs: e.finishedAt ? e.finishedAt.getTime() - e.startedAt.getTime() : null,
        finished: Boolean(e.finishedAt),
      }))
      .sort((a, b) => b.accuracy - a.accuracy || (a.timeMs ?? Infinity) - (b.timeMs ?? Infinity) || b.attempted - a.attempted)
      .map((r, i) => ({ ...r, rank: i + 1 }));
    const pairings = (ch.pairings as Pairing[]) ?? [];
    const upto = ch.status === "FINISHED" ? ch.rounds : ch.currentRound - 1;
    const royale =
      ch.mode === "ROYALE"
        ? royaleStandings(ch.participants, pairings, ch.entries, upto).map((s, i) => ({ ...s, rank: i + 1, name: nameOf.get(s.studentProfileId) ?? "Student" }))
        : null;
    const myPair = me ? pairings.find((p) => p.round === round && (p.a === me || p.b === me)) : undefined;
    const myEntry = me ? roundEntries.find((e) => e.studentProfileId === me) : undefined;
    let current = null;
    const canPlay = me && ch.status === "RUNNING" && (ch.mode === "RACER" || ch.participants.includes(me));
    if (canPlay && !myEntry?.finishedAt) {
      const index = myEntry?.index ?? 0;
      const moved = myEntry?.movesPlayed ?? 0;
      const pid = ch.puzzleIds[(round - 1) * ch.puzzleCount + index];
      const p = pid ? await prisma.puzzle.findUnique({ where: { id: pid }, select: { fen: true, moves: true, rating: true } }) : null;
      if (p) {
        const moves = p.moves.split(" ");
        const shown = moves.slice(0, 1 + 2 * moved);
        const after = playLine(p.fen, moves.slice(0, 1));
        current = {
          index,
          ply: moved,
          fen: p.fen,
          shownMoves: shown,
          playerColor: (after?.fen.split(" ")[1] === "w" ? "white" : "black") as "white" | "black",
          rating: p.rating,
        };
      }
    }
    puzzles = {
      id: ch.id,
      mode: ch.mode,
      theme: ch.theme ? themeLabel(ch.theme) : null,
      level: levelLabel,
      count: ch.puzzleCount,
      timeLimitSec: ch.timeLimitSec,
      rounds: ch.rounds,
      currentRound: round,
      status: ch.status,
      roundStartedAt: ch.roundStartedAt.toISOString(),
      roundEndsAt: ch.roundEndsAt.toISOString(),
      participant: me ? ch.mode === "RACER" || ch.participants.includes(me) : false,
      /** The viewer's key in rankings (a student's profile, or the coach's "coach:" key). */
      meKey: me,
      ranking,
      royale,
      myPairing: myPair ? { opponent: myPair.b ? nameOf.get(myPair.a === me ? myPair.b : myPair.a) ?? "Student" : null } : null,
      roundPairings:
        ch.mode === "ROYALE"
          ? pairings.filter((p) => p.round === round).map((p) => ({ a: nameOf.get(p.a) ?? "Student", b: p.b ? nameOf.get(p.b) ?? "Student" : null }))
          : null,
      mine: myEntry ? { solved: myEntry.solved, attempted: myEntry.attempted, index: myEntry.index, finished: Boolean(myEntry.finishedAt) } : null,
      current,
    };
  }

  // Auto awards for this class
  const awards: { title: string; name: string; detail: string }[] = [];
  const pts = (n: number) => `${n} pt${n === 1 ? "" : "s"}`;
  const top = <T,>(rows: T[], val: (r: T) => number) => {
    const best = rows.reduce<T | null>((b, r) => (val(r) > (b ? val(b) : 0) ? r : b), null);
    return best && val(best) > 0 ? best : null;
  };
  const starTop = top(sessionBoard, (r) => r.stars);
  if (starTop) awards.push({ title: "Top Stars", name: starTop.name, detail: `${starTop.stars} ★` });
  const liveTop = top(sessionBoard, (r) => r.live);
  if (liveTop) awards.push({ title: "Best at Practice", name: liveTop.name, detail: pts(liveTop.live) });
  if (tourney?.status === "FINISHED" && tourney.standings[0]) awards.push({ title: "Tournament Winner", name: tourney.standings[0].name, detail: pts(tourney.standings[0].score) });
  if (puzzles?.status === "FINISHED") {
    const w = puzzles.royale?.[0] ?? puzzles.ranking[0];
    if (w) awards.push({ title: "Puzzle Winner", name: w.name, detail: puzzles.mode === "ROYALE" ? pts((w as { points: number }).points) : `${(w as { solved: number }).solved}/${puzzles.count}` });
  }
  const overall = top(sessionBoard, (r) => r.total);
  if (overall) awards.push({ title: "Overall Performer", name: overall.name, detail: pts(overall.total) });

  return {
    serverNow: new Date().toISOString(),
    session: {
      id: ctx.session.id,
      status: ctx.session.status,
      version: ctx.session.version,
      batchName: ctx.batch.name,
      batchCode: ctx.batch.code,
      lectureName: ctx.instance.lectureName,
      date: ctx.instance.date.toISOString(),
      startTime: ctx.instance.startTime,
      endTime: ctx.instance.endTime,
      meetLink: ctx.instance.meetLink,
      scoring: { correct: ctx.session.pointsCorrect, firstBonus: ctx.session.pointsFirstBonus, wrong: ctx.session.pointsWrong, hint: ctx.session.pointsHint, timeSec: ctx.session.answerTimeSec },
      chatEnabled: ctx.session.chatEnabled,
    },
    /** The class tournament on the SMC board (latest), if any. */
    swiss: await swiss.classTournamentFor(ctx.session.id),
    viewer: { role: ctx.viewer.role, canManage: manage, name: ctx.viewer.name, studentProfileId: me },
    connected: {
      students: students.filter((s) => presentUsers.has(s.userId)).length,
      total: students.length,
    },
    students: manage
      ? students.map((s) => ({ studentProfileId: s.studentProfileId, name: s.name, lichess: s.lichess, present: presentUsers.has(s.userId) }))
      : null,
    levels: puzzleSettings.levels.filter((l) => l.enabled).map((l) => ({ key: l.key, label: l.label })),
    themes: PUZZLE_THEMES.map((t) => ({ key: t, label: themeLabel(t) })),
    live,
    positionsCount,
    chat: chatMessages,
    answerTimes: ANSWER_TIMES,
    tournament: tourney,
    puzzles,
    leaderboard: { session: sessionBoard, batch: batchBoard, resetAt: lastReset?.createdAt.toISOString() ?? null },
    stars: recentStars.map((s) => ({ name: nameOf.get(s.studentProfileId) ?? "Student", count: s.count, reason: s.reason, at: s.createdAt.toISOString() })),
    awards,
    points: CLASS_POINTS,
  };
}

export type ClassroomState = Awaited<ReturnType<typeof getClassroomState>>;
