import { getCurrentUser } from "@/lib/dal";
import { gameCommand, gameView, playMove, TournamentError } from "@/lib/tournaments/service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** A tournament game: GET its state, POST a move or a command. */
export async function GET(_req: Request, { params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await params;
  const user = await getCurrentUser();
  try {
    return Response.json(await gameView(gameId, user.id), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return Response.json({ error: e instanceof TournamentError ? e.message : "Not available" }, { status: 404 });
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await params;
  const user = await getCurrentUser();
  let body: { action?: string; uci?: string };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }
  try {
    let error: string | null = null;
    if (body.action === "move") {
      const r = await playMove(gameId, user.id, String(body.uci ?? ""));
      if (!r.ok) error = r.error;
    } else if (body.action === "resign" || body.action === "draw-offer" || body.action === "draw-decline" || body.action === "flag") {
      await gameCommand(gameId, user.id, body.action);
    } else {
      return Response.json({ error: "Unknown action" }, { status: 400 });
    }
    // Always answer with the fresh state, so the player's screen is right at once.
    return Response.json({ error, state: await gameView(gameId, user.id) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof TournamentError) return Response.json({ error: e.message }, { status: 400 });
    console.error("[tournament game]", e);
    return Response.json({ error: "Something went wrong." }, { status: 500 });
  }
}
