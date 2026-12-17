import { getCurrentUser } from "@/lib/dal";
import { gameVersion } from "@/lib/tournaments/service";
import { versionStream } from "@/lib/tournaments/sse";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request, { params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await params;
  await getCurrentUser();
  const v = await gameVersion(gameId);
  if (v === null) return new Response("Not found", { status: 404 });
  return versionStream(req, "game", gameId, v);
}
