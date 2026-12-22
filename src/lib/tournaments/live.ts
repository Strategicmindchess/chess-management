import "server-only";

import { prisma } from "@/lib/prisma";

/**
 * Live updates for tournament pages and games (Server-Sent Events).
 * Every change bumps a `version` on the game or tournament row. Changes made
 * in this server process are pushed at once (games with their full new state,
 * so screens don't have to ask again); one shared poller (one query a second
 * for all open screens) catches changes made by another instance, so nobody
 * is left with stale data for long.
 */

type Kind = "game" | "tournament";
/** `data` is the ready-made JSON of the event. */
type Listener = (data: string) => void;
type Channel = { version: number; listeners: Set<Listener> };

const g = globalThis as unknown as {
  __smcSwissLive2?: {
    channels: Map<string, Channel>;
    timer: ReturnType<typeof setInterval> | null;
    polling: boolean;
    /** Called when the database has a newer version of a game than this server showed. */
    onGame: ((id: string) => void) | null;
  };
};
const live = (g.__smcSwissLive2 ??= { channels: new Map(), timer: null, polling: false, onGame: null });

const key = (kind: Kind, id: string) => `${kind}:${id}`;

function emit(k: string, v: number, data?: string, force = false) {
  const ch = live.channels.get(k);
  if (!ch) return;
  // The same version again is only worth sending with a state (e.g. ratings added).
  if (!force && (v < ch.version || (v === ch.version && !data))) return;
  ch.version = v;
  const text = data ?? JSON.stringify({ v });
  for (const l of ch.listeners) l(text);
}

async function poll() {
  if (live.polling) return;
  const games: string[] = [];
  const tournaments: string[] = [];
  for (const k of live.channels.keys()) {
    const [kind, id] = k.split(":");
    (kind === "game" ? games : tournaments).push(id);
  }
  if (!games.length && !tournaments.length) return;
  live.polling = true;
  try {
    const [gs, ts] = await Promise.all([
      games.length ? prisma.swissGame.findMany({ where: { id: { in: games } }, select: { id: true, version: true } }) : [],
      tournaments.length ? prisma.swissTournament.findMany({ where: { id: { in: tournaments } }, select: { id: true, version: true } }) : [],
    ]);
    for (const x of gs) {
      const ch = live.channels.get(key("game", x.id));
      if (!ch || x.version <= ch.version) continue;
      if (live.onGame) live.onGame(x.id);
      else emit(key("game", x.id), x.version);
    }
    for (const x of ts) emit(key("tournament", x.id), x.version);
  } finally {
    live.polling = false;
  }
}

export function subscribe(kind: Kind, id: string, version: number, listener: Listener): () => void {
  const k = key(kind, id);
  let ch = live.channels.get(k);
  if (!ch) {
    ch = { version, listeners: new Set() };
    live.channels.set(k, ch);
  }
  ch.listeners.add(listener);
  live.timer ??= setInterval(() => void poll().catch(() => undefined), 1000);
  return () => {
    const cur = live.channels.get(k);
    if (!cur) return;
    cur.listeners.delete(listener);
    if (cur.listeners.size === 0) live.channels.delete(k);
    if (live.channels.size === 0 && live.timer) {
      clearInterval(live.timer);
      live.timer = null;
    }
  };
}

/** The newest version this server knows of, or null when nobody is watching it here. */
export function knownVersion(kind: Kind, id: string): number | null {
  return live.channels.get(key(kind, id))?.version ?? null;
}

/** Push a new version (with its state, if we have it) to screens on this server right away. */
export function notify(kind: Kind, id: string, version: number, data?: string, force = false) {
  emit(key(kind, id), version, data, force);
}

/** Lets the games module reload and push a game that changed on another server. */
export function onRemoteGameChange(fn: (id: string) => void) {
  live.onGame = fn;
}

export async function bumpTournament(id: string) {
  const row = await prisma.swissTournament.update({ where: { id }, data: { version: { increment: 1 } }, select: { version: true } });
  notify("tournament", id, row.version);
  return row.version;
}
