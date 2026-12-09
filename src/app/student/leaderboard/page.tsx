import { StudentLeaderboardClient } from "./student-leaderboard-client";
import { requireRole } from "@/lib/dal";
import { Role } from "@/lib/enums";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";

export const dynamic = 'force-dynamic';

export default async function StudentLeaderboardPage() {
  const user = await requireRole([Role.STUDENT]);
  const student = await prisma.studentProfile.findUnique({
    where: { userId: user.id },
    select: { enrollments: { select: { id: true }, take: 1 } },
  });

  if (!student?.enrollments.length) redirect("/student");

  return <StudentLeaderboardClient />;
}

