"use server";

import { getCurrentUser, requireRole } from "@/lib/dal";
import { Role } from "@/lib/enums";
import { prisma } from "@/lib/prisma";
import * as svc from "@/lib/classroom/service";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

async function run<T>(sessionId: string, fn: (ctx: svc.Ctx) => Promise<T>): Promise<Result<T>> {
  try {
    const user = await getCurrentUser();
    const ctx = await svc.loadCtx(await svc.toViewer(user), String(sessionId));
    return { ok: true, data: await fn(ctx) };
  } catch (err) {
    if ((err as { digest?: string })?.digest?.startsWith?.("NEXT_REDIRECT")) throw err;
    if (err instanceof svc.ClassroomError) return { ok: false, error: err.message };
    console.error("[classroom]", err);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}

const str = (v: unknown, max = 200) => String(v ?? "").slice(0, max);
const uciList = (v: unknown) => (Array.isArray(v) ? v.map((m) => str(m, 6)).slice(0, 20) : []);

export async function getClassroomStateAction(sessionId: string) {
  return run(sessionId, (ctx) => svc.getClassroomState(ctx));
}

// Live Board
export async function publishPositionAction(
  sessionId: string,
  input: { fen: string; orientation: string; answers: string[][]; hint?: string; theme?: string; timeLimitSec?: number },
) {
  return run(sessionId, (ctx) =>
    svc.publishPosition(ctx, {
      fen: str(input?.fen, 120),
      orientation: str(input?.orientation, 5),
      answers: Array.isArray(input?.answers) ? input.answers.slice(0, 10).map(uciList) : [],
      hint: input?.hint ? str(input.hint, 300) : undefined,
      theme: input?.theme ? str(input.theme, 40) : undefined,
      timeLimitSec: Number(input?.timeLimitSec),
    }),
  );
}
export async function updatePositionAction(sessionId: string, positionId: string, change: "hint" | "solution" | "close" | "time") {
  if (!["hint", "solution", "close", "time"].includes(change)) return { ok: false as const, error: "Unknown action." };
  return run(sessionId, (ctx) => svc.updatePosition(ctx, str(positionId, 40), change));
}
export async function updateScoringAction(sessionId: string, s: { correct: number; firstBonus: number; wrong: number; hint?: number; timeSec?: number }) {
  return run(sessionId, (ctx) =>
    svc.updateScoring(ctx, {
      correct: Number(s?.correct),
      firstBonus: Number(s?.firstBonus),
      wrong: Number(s?.wrong),
      hint: s?.hint === undefined ? undefined : Number(s.hint),
      timeSec: s?.timeSec === undefined ? undefined : Number(s.timeSec),
    }),
  );
}
export async function submitLiveAnswerAction(sessionId: string, positionId: string, line: string[], triesSoFar?: number) {
  const tries = Number.isInteger(triesSoFar) && (triesSoFar as number) >= 0 ? (triesSoFar as number) : undefined;
  return run(sessionId, (ctx) => svc.submitLiveAnswer(ctx, str(positionId, 40), uciList(line), tries));
}
/** One Live Board move: the reply from the coach's line comes back, or the try is checked. */
export async function liveStepAction(sessionId: string, positionId: string, line: string[], triesSoFar?: number) {
  const tries = Number.isInteger(triesSoFar) && (triesSoFar as number) >= 0 ? (triesSoFar as number) : undefined;
  return run(sessionId, (ctx) => svc.liveStep(ctx, str(positionId, 40), uciList(line), tries));
}
export async function takeHintAction(sessionId: string, positionId: string) {
  return run(sessionId, (ctx) => svc.takeHint(ctx, str(positionId, 40)));
}

// Chat
export async function sendChatAction(sessionId: string, text: string) {
  return run(sessionId, (ctx) => svc.sendChat(ctx, str(text, 300)));
}
export async function deleteChatAction(sessionId: string, messageId: string) {
  return run(sessionId, (ctx) => svc.deleteChat(ctx, str(messageId, 40)));
}
export async function setChatEnabledAction(sessionId: string, enabled: boolean) {
  return run(sessionId, (ctx) => svc.setChatEnabled(ctx, Boolean(enabled)));
}

// Assignment report (read-only)
export async function getAssignmentReportAction(sessionId: string) {
  return run(sessionId, (ctx) => svc.assignmentReport(ctx));
}

// Tournament
export async function createTournamentAction(
  sessionId: string,
  input: { timeControl: string; rounds: number; studentProfileIds: string[]; coachPlays: boolean; coachLichess?: string },
) {
  return run(sessionId, (ctx) =>
    svc.createTournament(ctx, {
      timeControl: str(input?.timeControl, 5),
      rounds: Number(input?.rounds),
      studentProfileIds: Array.isArray(input?.studentProfileIds) ? input.studentProfileIds.map((s) => str(s, 40)).slice(0, 60) : [],
      coachPlays: Boolean(input?.coachPlays),
      coachLichess: input?.coachLichess ? str(input.coachLichess, 30) : undefined,
    }),
  );
}
export async function startNextRoundAction(sessionId: string, tournamentId: string) {
  return run(sessionId, (ctx) => svc.startNextRound(ctx, str(tournamentId, 40)));
}
export async function syncTournamentAction(sessionId: string, tournamentId: string) {
  return run(sessionId, (ctx) => svc.syncTournament(ctx, str(tournamentId, 40)));
}
export async function retryGameAction(sessionId: string, gameId: string) {
  return run(sessionId, (ctx) => svc.retryGame(ctx, str(gameId, 40)));
}
export async function setGameResultAction(sessionId: string, gameId: string, result: string) {
  return run(sessionId, (ctx) => svc.setGameResult(ctx, str(gameId, 40), str(result, 8)));
}
export async function finishTournamentAction(sessionId: string, tournamentId: string) {
  return run(sessionId, (ctx) => svc.finishTournament(ctx, str(tournamentId, 40)));
}

// Puzzle Racer / Royale
export async function createChallengeAction(
  sessionId: string,
  input: { mode: "RACER" | "ROYALE"; theme: string | null; level: string; count: number; timeLimitSec: number; rounds: number; coachPlays?: boolean },
) {
  return run(sessionId, (ctx) =>
    svc.createChallenge(ctx, {
      coachPlays: input?.coachPlays === true,
      mode: input?.mode === "ROYALE" ? "ROYALE" : "RACER",
      theme: input?.theme ? str(input.theme, 40) : null,
      level: str(input?.level, 20),
      count: Number(input?.count),
      timeLimitSec: Number(input?.timeLimitSec),
      rounds: Number(input?.rounds),
    }),
  );
}
export async function nextRoyaleRoundAction(sessionId: string, challengeId: string) {
  return run(sessionId, (ctx) => svc.nextRoyaleRound(ctx, str(challengeId, 40)));
}
export async function endChallengeAction(sessionId: string, challengeId: string) {
  return run(sessionId, (ctx) => svc.endChallenge(ctx, str(challengeId, 40)));
}
export async function challengeMoveAction(sessionId: string, challengeId: string, index: number, ply: number, uci: string) {
  if (!Number.isInteger(index) || !Number.isInteger(ply) || index < 0 || ply < 0 || ply > 30) {
    return { ok: false as const, error: "Invalid move." };
  }
  return run(sessionId, (ctx) => svc.challengeMove(ctx, str(challengeId, 40), index, ply, str(uci, 6)));
}

// Stars, scores, class
export async function awardStarsAction(sessionId: string, input: { studentProfileId: string; count: number; reason: string }) {
  return run(sessionId, (ctx) =>
    svc.awardStars(ctx, { studentProfileId: str(input?.studentProfileId, 40), count: Number(input?.count), reason: str(input?.reason, 200) }),
  );
}
export async function resetBatchScoresAction(sessionId: string) {
  return run(sessionId, (ctx) => svc.resetBatchScores(ctx));
}
export async function endClassAction(sessionId: string) {
  return run(sessionId, (ctx) => svc.endClass(ctx));
}

// Super Admin
export async function saveClassroomSettingsAction(input: { enabled: boolean; coachesCanAwardStars: boolean; coachesCanResetScores: boolean }) {
  const user = await requireRole([Role.ADMIN]);
  const data = {
    enabled: Boolean(input?.enabled),
    coachesCanAwardStars: Boolean(input?.coachesCanAwardStars),
    coachesCanResetScores: Boolean(input?.coachesCanResetScores),
    updatedByUserId: user.id,
  };
  await prisma.classroomSettings.upsert({ where: { id: "default" }, create: { id: "default", ...data }, update: data });
  return { ok: true as const };
}

// Class tournament on the SMC board (no outside accounts)
export async function createClassSwissAction(sessionId: string, input: { timeControl: string; rounds: number }) {
  return run(sessionId, (ctx) => svc.createClassSwiss(ctx, { timeControl: str(input?.timeControl, 10), rounds: Number(input?.rounds) }));
}
export async function joinClassSwissAction(sessionId: string, tournamentId: string) {
  return run(sessionId, (ctx) => svc.joinClassSwiss(ctx, str(tournamentId, 40)));
}
export async function startClassSwissAction(sessionId: string, tournamentId: string) {
  return run(sessionId, (ctx) => svc.startClassSwiss(ctx, str(tournamentId, 40)));
}
export async function cancelClassSwissAction(sessionId: string, tournamentId: string) {
  return run(sessionId, (ctx) => svc.cancelClassSwiss(ctx, str(tournamentId, 40)));
}
export async function setClassSwissResultAction(sessionId: string, gameId: string, result: string) {
  const r = result === "1-0" || result === "0-1" || result === "1/2-1/2" ? result : null;
  if (!r) return { ok: false as const, error: "Pick a result." };
  return run(sessionId, (ctx) => svc.setClassSwissResult(ctx, str(gameId, 40), r));
}
export async function disqualifyClassSwissAction(sessionId: string, playerId: string, disqualified: boolean) {
  return run(sessionId, (ctx) => svc.disqualifyClassSwiss(ctx, str(playerId, 40), disqualified === true));
}
