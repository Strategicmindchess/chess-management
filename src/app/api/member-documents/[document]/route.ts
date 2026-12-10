import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { requireRole } from "@/lib/dal";
import { Role } from "@/lib/enums";

export const runtime = "nodejs";
const documents = {
  "coach-policy": { file: "SMC_Coach_Penalty_Policy.pdf", roles: [Role.ADMIN, Role.TEACHER] },
  "holiday-policy": { file: "SMC_Holiday_Policy_2027.pdf", roles: [Role.ADMIN, Role.TEACHER, Role.STUDENT] },
  "level-assessment": { file: "SMC_Chess_Level_Assessment.pdf", roles: [Role.ADMIN, Role.TEACHER, Role.STUDENT] },
};

export async function GET(request: NextRequest, { params }: { params: Promise<{ document: string }> }) {
  const { document } = await params;
  if (!Object.prototype.hasOwnProperty.call(documents, document)) {
    return new NextResponse("Document not found", { status: 404 });
  }
  const entry = documents[document as keyof typeof documents];
  await requireRole(entry.roles);
  const file = await readFile(path.join(process.cwd(), "docs/member-documents", entry.file));
  const disposition = request.nextUrl.searchParams.get("download") === "1" ? "attachment" : "inline";
  return new NextResponse(new Uint8Array(file), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": disposition + '; filename="' + entry.file + '"',
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
