import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/dal";
import { liveClassesFor, toViewer } from "@/lib/classroom/service";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Classes on right now for the signed-in coach or student (for the "Rejoin classroom" bar). */
export async function GET() {
  const user = await getCurrentUser().catch(() => null);
  if (!user) return NextResponse.json({ classes: [] }, { status: 401 });
  try {
    const classes = await liveClassesFor(await toViewer(user));
    return NextResponse.json({ classes }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ classes: [] });
  }
}
