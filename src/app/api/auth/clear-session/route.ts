import { NextResponse } from "next/server";
import { endSession } from "@/services/auth/session";
import { withLogging } from "../../../../lib/api-logger";
import { publicUrl } from "@/lib/public-url";

export let GET = withLogging(async function(request: Request) {
    await endSession();
    const url = publicUrl(request, "/login");
    return NextResponse.redirect(url);
    });
