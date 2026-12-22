import { gameCommand, gameView, playMove, TournamentError } from "@/lib/tournaments/service";
import { tournamentUser } from "@/lib/tournaments/viewer";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** A tournament game: GET its state, POST a move or a command. */
export async function GET(_req: Request, { params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await params;
  const user = await tournamentUser();
  try {
    return Response.json(await gameView(gameId, user.id), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (!(e instanceof TournamentError)) console.error("[tournament game]", e);
    return Response.json({ error: e instanceof TournamentError ? e.message : "Not available" }, { status: e instanceof TournamentError ? 404 : 500 });
  }
}

export async function POST(req: Request, { params }: { params: Promise<{ gameId: string }> }) {
  // The player's clock stops when their move reaches us, not when we are done with it.
  const at = Date.now();
  const { gameId } = await params;
  const user = await tournamentUser();
  let body: { action?: string; uci?: string; ply?: number };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }
  try {
    let error: string | null = null;
    if (body.action === "move") {
      const r = await playMove(gameId, user.id, String(body.uci ?? ""), { ply: Number.isInteger(body.ply) ? body.ply : undefined, at });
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
