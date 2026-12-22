import { tick, tournamentVersion } from "@/lib/tournaments/service";
import { versionStream } from "@/lib/tournaments/sse";
import { tournamentUser } from "@/lib/tournaments/viewer";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await tournamentUser();
  const v = await tournamentVersion(id);
  if (v === null) return new Response("Not found", { status: 404 });
  return versionStream(req, "tournament", id, v, { onPing: () => void tick().catch(() => undefined) });
}
