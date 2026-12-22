import { gameView } from "@/lib/tournaments/service";
import { versionStream } from "@/lib/tournaments/sse";
import { tournamentUser } from "@/lib/tournaments/viewer";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request, { params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await params;
  const user = await tournamentUser();
  const state = await gameView(gameId, user.id).catch(() => null);
  if (!state) return new Response("Not found", { status: 404 });
  return versionStream(req, "game", gameId, state.version, { first: JSON.stringify({ v: state.version, g: state }) });
}
