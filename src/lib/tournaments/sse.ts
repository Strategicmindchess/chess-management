import "server-only";

import { subscribe } from "@/lib/tournaments/live";

/**
 * Server-Sent Events: {"v": version} whenever the game/tournament changes,
 * and for games also "g", the new state, so the screen needs no extra request.
 * `first` is the first event (the state as it is now).
 */
export function versionStream(req: Request, kind: "game" | "tournament", id: string, version: number, opts: { first?: string; onPing?: () => void } = {}) {
  const enc = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream({
    start(controller) {
      let closed = false;
      const send = (text: string) => {
        if (closed) return;
        try {
          controller.enqueue(enc.encode(text));
        } catch {
          cleanup();
        }
      };
      send(`retry: 1000\ndata: ${opts.first ?? JSON.stringify({ v: version })}\n\n`);
      const unsubscribe = subscribe(kind, id, version, (data) => send(`data: ${data}\n\n`));
      const ping = setInterval(() => {
        send(`event: ping\ndata: 1\n\n`);
        opts.onPing?.();
      }, 5000);
      cleanup = () => {
        if (closed) return;
        closed = true;
        unsubscribe();
        clearInterval(ping);
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };
      req.signal.addEventListener("abort", () => cleanup());
    },
    cancel() {
      cleanup();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
