import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/dal";
import { Role } from "@/lib/enums";
import { withLogging } from "../../../../../lib/api-logger";

export const dynamic = "force-dynamic";
export let GET = withLogging(async function(_req: NextRequest, { params }: { params: Promise<{ batchId: string }> }) {
    try {
    await requireRole([Role.ADMIN]);
    const { batchId } = await params;

    const instances = await prisma.classInstance.findMany({
      where: { batchId },
      include: {
        coach: {
          include: {
            user: { select: { name: true } },
          },
        },
      },
      orderBy: [{ date: "asc" }, { startTime: "asc" }],
    });

    const sessions = instances.map((inst) => ({
      id: inst.id,
      date: inst.date.toISOString(),
      startTime: inst.startTime,
      endTime: inst.endTime,
      status: inst.status,
      lectureName: inst.lectureName,
      sessionNumber: inst.sessionNumber,
      coachProfileId: inst.coachProfileId,
      coachPay: inst.coachPay,
      meetLinkOverride: inst.meetLinkOverride,
      coachName: inst.coach?.user?.name || null,
    }));

    const enrollments = await prisma.batchStudent.findMany({
      where: { batchId },
      select: { student: { select: { id: true, user: { select: { name: true } } } } },
    });
    const students = enrollments.map(({ student }) => ({ id: student.id, name: student.user.name }));
    return NextResponse.json({ sessions, students });
    } catch (err: unknown) {
    console.error("Failed to fetch batch sessions:", err);
    return NextResponse.json(
      { error: "Unable to load sessions. Please retry." },
      { status: 500 }
    );
    }
    });
