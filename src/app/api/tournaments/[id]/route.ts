import { TournamentError, tournamentView } from "@/lib/tournaments/service";
import { tournamentUser } from "@/lib/tournaments/viewer";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** The tournament page's state: standings, pairings, your game. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await tournamentUser();
  try {
    return Response.json(await tournamentView(id, user.id, user.role), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (!(e instanceof TournamentError)) console.error("[tournament]", e);
    return Response.json({ error: e instanceof TournamentError ? e.message : "Not available" }, { status: e instanceof TournamentError ? 404 : 500 });
  }
}
