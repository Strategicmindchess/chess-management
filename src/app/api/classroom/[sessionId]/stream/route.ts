import { getCurrentUser } from "@/lib/dal";
import { ClassroomError, loadCtx, toViewer, touchPresence } from "@/lib/classroom/service";
import { subscribe } from "@/lib/classroom/live";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * Live classroom updates (Server-Sent Events). Sends {"v": version} whenever
 * the classroom changes; the screen then fetches its own role-filtered state.
 * The browser reconnects by itself if the connection drops.
 */
export async function GET(req: Request, { params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const user = await getCurrentUser();
  let ctx;
  try {
    ctx = await loadCtx(await toViewer(user), sessionId);
  } catch (e) {
    return new Response(e instanceof ClassroomError ? e.message : "Not available", { status: 403 });
  }
  await touchPresence(ctx).catch(() => undefined);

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
      send(`retry: 3000\ndata: ${JSON.stringify({ v: ctx.session.version })}\n\n`);
      const unsubscribe = subscribe(sessionId, ctx.session.version, (v) => send(`data: ${JSON.stringify({ v })}\n\n`));
      const ping = setInterval(() => send(`: ping\n\n`), 15_000);
      const presence = setInterval(() => touchPresence(ctx).catch(() => undefined), 20_000);
      cleanup = () => {
        if (closed) return;
        closed = true;
        unsubscribe();
        clearInterval(ping);
        clearInterval(presence);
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
