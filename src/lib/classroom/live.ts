import "server-only";

import { prisma } from "@/lib/prisma";

/**
 * Live updates for open classroom screens (Server-Sent Events).
 * Every change bumps ClassroomSession.version. Each server process keeps one
 * watcher per open classroom that reads that number once a second and tells
 * all of its connected screens; changes made in this process are pushed at
 * once. Screens then fetch the new state, so a dropped connection or a second
 * server instance can never leave anyone with stale data for long.
 */

type Listener = (version: number) => void;
type Watcher = { version: number; listeners: Set<Listener>; timer: ReturnType<typeof setInterval> };

const g = globalThis as unknown as { __smcClassroomWatchers?: Map<string, Watcher> };
const watchers = (g.__smcClassroomWatchers ??= new Map());

async function readVersion(sessionId: string) {
  const row = await prisma.classroomSession.findUnique({ where: { id: sessionId }, select: { version: true } });
  return row?.version ?? -1;
}

function emit(w: Watcher, v: number) {
  if (v === w.version) return;
  w.version = v;
  for (const l of w.listeners) l(v);
}

export function subscribe(sessionId: string, initialVersion: number, listener: Listener): () => void {
  let w = watchers.get(sessionId);
  if (!w) {
    const created: Watcher = {
      version: initialVersion,
      listeners: new Set(),
      timer: setInterval(() => {
        readVersion(sessionId)
          .then((v) => emit(created, v))
          .catch(() => undefined);
      }, 1000),
    };
    w = created;
    watchers.set(sessionId, w);
  }
  w.listeners.add(listener);
  return () => {
    const cur = watchers.get(sessionId);
    if (!cur) return;
    cur.listeners.delete(listener);
    if (cur.listeners.size === 0) {
      clearInterval(cur.timer);
      watchers.delete(sessionId);
    }
  };
}

/** Bump the version after a change and push it to screens on this server at once. */
export async function bump(sessionId: string) {
  const row = await prisma.classroomSession.update({
    where: { id: sessionId },
    data: { version: { increment: 1 } },
    select: { version: true },
  });
  const w = watchers.get(sessionId);
  if (w) emit(w, row.version);
  return row.version;
}
