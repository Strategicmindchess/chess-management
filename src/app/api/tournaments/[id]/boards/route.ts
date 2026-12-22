import { liveBoards } from "@/lib/tournaments/service";
import { tournamentUser } from "@/lib/tournaments/viewer";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** The positions and clocks of the games being played now, for the small boards. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await tournamentUser();
  try {
    return Response.json(await liveBoards(id), { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[tournament boards]", e);
    return Response.json({ error: "Not available" }, { status: 500 });
  }
}
