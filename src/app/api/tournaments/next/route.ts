import { getCurrentUser } from "@/lib/dal";
import { nextTournament } from "@/lib/tournaments/service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** The next open tournament, for the floating bar in the student and coach portals. */
export async function GET() {
  const user = await getCurrentUser();
  try {
    return Response.json({ next: await nextTournament(user.id) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    console.error("[tournaments/next]", e);
    return Response.json({ next: null }, { headers: { "Cache-Control": "no-store" } });
  }
}
