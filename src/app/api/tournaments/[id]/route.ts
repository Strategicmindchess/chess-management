import { getCurrentUser } from "@/lib/dal";
import { TournamentError, tournamentView } from "@/lib/tournaments/service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** The tournament page's state: standings, pairings, your game. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  try {
    return Response.json(await tournamentView(id, user.id, user.role), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return Response.json({ error: e instanceof TournamentError ? e.message : "Not available" }, { status: 404 });
  }
}
