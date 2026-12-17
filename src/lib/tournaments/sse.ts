import "server-only";

import { subscribe } from "@/lib/tournaments/live";

/** Server-Sent Events: sends {"v": version} whenever the game/tournament changes. */
export function versionStream(req: Request, kind: "game" | "tournament", id: string, version: number, onPing?: () => void) {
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
      send(`retry: 2000\ndata: ${JSON.stringify({ v: version })}\n\n`);
      const unsubscribe = subscribe(kind, id, version, (v) => send(`data: ${JSON.stringify({ v })}\n\n`));
      const ping = setInterval(() => {
        send(`: ping\n\n`);
        onPing?.();
      }, 15_000);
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
