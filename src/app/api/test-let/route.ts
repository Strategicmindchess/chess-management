import { NextResponse } from "next/server";
import { withLogging } from "@/lib/api-logger";

export let GET = withLogging(async function() {
  return NextResponse.json({ ok: true });
});
