"use server";

import { requireRole } from "@/lib/dal";
import { prisma } from "@/lib/prisma";
import { Role } from "@/lib/enums";
import {
  banPlayer,
  cancelTournament,
  createTournament,
  deleteChat,
  postChat,
  getSettings,
  getTournamentUsername,
  join,
  listBanned,
  removeByCoach,
  ratingList,
  setTournamentUsername,
  listTournaments,
  saveSettings,
  setDisqualified,
  setResult,
  startNow,
  unbanUser,
  updateScheduled,
  withdraw,
  type Kind,
  type Slot,
} from "@/lib/tournaments/service";

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

async function wrap<T>(fn: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await fn() };
  } catch (err) {
    if ((err as { digest?: string })?.digest?.startsWith?.("NEXT_REDIRECT")) throw err;
    console.error("[tournament-actions]", err);
    return { ok: false, error: err instanceof Error && err.message.length < 200 ? err.message : "Something went wrong." };
  }
}

const anyone = () => requireRole([Role.ADMIN, Role.TEACHER, Role.STUDENT]);
const admin = () => requireRole([Role.ADMIN]);
/** Admins, and coaches as tournament moderators. */
const moderator = () => requireRole([Role.ADMIN, Role.TEACHER]);

/** The viewer's tournament username (null until they choose one). */
export async function getTournamentUsernameAction() {
  return wrap(async () => getTournamentUsername((await anyone()).id));
}

/** Choose the tournament username — once; it is fixed afterwards. */
export async function setTournamentUsernameAction(username: string) {
  return wrap(async () => setTournamentUsername((await anyone()).id, String(username ?? "").slice(0, 40)));
}

export async function joinTournamentAction(id: string) {
  return wrap(async () => {
    const u = await anyone();
    await join(id, { id: u.id, name: u.name, role: u.role });
  });
}

export async function withdrawTournamentAction(id: string) {
  return wrap(async () => {
    const u = await anyone();
    await withdraw(id, u.id);
  });
}

export async function listTournamentsAction() {
  return wrap(async () => {
    const u = await anyone();
    const l = await listTournaments();
    const ids = [...l.upcoming, ...l.running, ...l.finished].map((t) => t.id);
    const mine = await prisma.swissPlayer.findMany({ where: { userId: u.id, tournamentId: { in: ids } }, select: { tournamentId: true, withdrawn: true, disqualified: true } });
    const joined = new Map(mine.map((m) => [m.tournamentId, !m.withdrawn]));
    const left = new Set(mine.filter((m) => m.withdrawn && !m.disqualified).map((m) => m.tournamentId));
    const map = (t: (typeof l.upcoming)[number]) => ({
      id: t.id,
      name: t.name,
      kind: t.kind,
      timeControl: t.timeControl,
      rounds: t.rounds,
      status: t.status,
      startsAt: t.startsAt.toISOString(),
      players: t._count.players,
      currentRound: t.currentRound,
      note: t.note,
      joined: joined.get(t.id) ?? false,
      /** Left it (or missed a game): the button says Rejoin. */
      left: left.has(t.id),
    });
    return { upcoming: l.upcoming.map(map), running: l.running.map(map), finished: l.finished.map(map) };
  });
}

type TForm = { name: string; kind: Kind; timeControl: string; rounds: number; startsAt: string };

export async function createTournamentAction(f: TForm) {
  return wrap(async () => {
    const a = await admin();
    const t = await createTournament({ ...f, rounds: Number(f.rounds), startsAt: new Date(f.startsAt), createdByUserId: a.id });
    return t.id;
  });
}

export async function updateTournamentAction(id: string, f: TForm) {
  return wrap(async () => {
    await admin();
    await updateScheduled(id, { ...f, rounds: Number(f.rounds), startsAt: new Date(f.startsAt) });
  });
}

export async function cancelTournamentAction(id: string, note: string) {
  return wrap(async () => {
    await admin();
    await cancelTournament(id, note);
  });
}

export async function startTournamentNowAction(id: string) {
  return wrap(async () => {
    await admin();
    await startNow(id);
  });
}

export async function setGameResultAction(gameId: string, result: "1-0" | "0-1" | "1/2-1/2") {
  return wrap(async () => {
    await admin();
    if (!["1-0", "0-1", "1/2-1/2"].includes(result)) throw new Error("Unknown result.");
    await setResult(gameId, result);
  });
}

export async function disqualifyPlayerAction(playerId: string, disqualified: boolean) {
  return wrap(async () => {
    await admin();
    await setDisqualified(playerId, disqualified);
  });
}

/** Coach (or admin): take a player out of an open or running tournament. */
export async function removePlayerAction(playerId: string) {
  return wrap(async () => {
    await moderator();
    await removeByCoach(String(playerId));
  });
}

/** Admin: ban a player from all SMC tournaments for cheating. */
export async function banPlayerAction(playerId: string, reason: string) {
  return wrap(async () => {
    const a = await admin();
    await banPlayer(String(playerId), String(reason ?? "").slice(0, 300), a.id);
  });
}

export async function unbanUserAction(userId: string) {
  return wrap(async () => {
    await admin();
    await unbanUser(String(userId));
  });
}

export async function listBannedAction() {
  return wrap(async () => {
    await admin();
    return listBanned();
  });
}

/** The SMC rating list (everyone who has played a rated tournament game). */
export async function ratingListAction() {
  return wrap(async () => ratingList((await anyone()).id));
}

export async function getTournamentSettingsAction() {
  return wrap(async () => {
    await admin();
    const s = await getSettings();
    return { enabled: s.enabled, rapidPoints: s.rapidPoints, blitzPoints: s.blitzPoints, daysAhead: s.daysAhead, slots: s.slots };
  });
}

export async function saveTournamentSettingsAction(input: { enabled: boolean; rapidPoints: number; blitzPoints: number; daysAhead: number; slots: Slot[] }) {
  return wrap(async () => {
    await admin();
    await saveSettings(input);
  });
}

/** Write in a tournament's chat (players who joined, and admins). */
export async function postTournamentChatAction(id: string, text: string) {
  return wrap(async () => {
    const u = await anyone();
    if (typeof text !== "string") throw new Error("Type a message first.");
    await postChat(id, { id: u.id, name: u.name, role: u.role }, text);
  });
}

/** Admin or coach: hide a chat message. */
export async function deleteTournamentChatAction(messageId: string) {
  return wrap(async () => {
    await moderator();
    await deleteChat(String(messageId));
  });
}
