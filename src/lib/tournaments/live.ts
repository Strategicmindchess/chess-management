import "server-only";

import { prisma } from "@/lib/prisma";

/**
 * Live updates for tournament pages and games (Server-Sent Events).
 * Every change bumps a `version` on the game or tournament row. Changes made
 * in this server process are pushed at once; one shared poller (one query a
 * second for all open screens) catches changes made by another instance, so
 * nobody is left with stale data for long.
 */

type Kind = "game" | "tournament";
type Listener = (version: number) => void;
type Channel = { version: number; listeners: Set<Listener> };

const g = globalThis as unknown as { __smcSwissLive?: { channels: Map<string, Channel>; timer: ReturnType<typeof setInterval> | null } };
const live = (g.__smcSwissLive ??= { channels: new Map(), timer: null });

const key = (kind: Kind, id: string) => `${kind}:${id}`;

function emit(k: string, v: number) {
  const ch = live.channels.get(k);
  if (!ch || v <= ch.version) return;
  ch.version = v;
  for (const l of ch.listeners) l(v);
}

async function poll() {
  const games: string[] = [];
  const tournaments: string[] = [];
  for (const k of live.channels.keys()) {
    const [kind, id] = k.split(":");
    (kind === "game" ? games : tournaments).push(id);
  }
  if (!games.length && !tournaments.length) return;
  const [gs, ts] = await Promise.all([
    games.length ? prisma.swissGame.findMany({ where: { id: { in: games } }, select: { id: true, version: true } }) : [],
    tournaments.length ? prisma.swissTournament.findMany({ where: { id: { in: tournaments } }, select: { id: true, version: true } }) : [],
  ]);
  for (const x of gs) emit(key("game", x.id), x.version);
  for (const x of ts) emit(key("tournament", x.id), x.version);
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

/** Push a new version to screens on this server right away. */
export function notify(kind: Kind, id: string, version: number) {
  emit(key(kind, id), version);
}

export async function bumpTournament(id: string) {
  const row = await prisma.swissTournament.update({ where: { id }, data: { version: { increment: 1 } }, select: { version: true } });
  notify("tournament", id, row.version);
  return row.version;
}
