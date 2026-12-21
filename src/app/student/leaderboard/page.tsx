import { StudentLeaderboardClient } from "./student-leaderboard-client";
import { requireEnrolledStudent } from "@/lib/dal";
import { prisma } from "@/lib/prisma";
import { redirect } from "next/navigation";

export const dynamic = 'force-dynamic';

export default async function StudentLeaderboardPage() {
  const user = await requireEnrolledStudent();
  const student = await prisma.studentProfile.findUnique({
    where: { userId: user.id },
    select: { enrollments: { select: { id: true }, take: 1 } },
  });

  if (!student?.enrollments.length) redirect("/student");

  return <StudentLeaderboardClient />;
}

