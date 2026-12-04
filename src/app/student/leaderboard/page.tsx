import { StudentLeaderboardClient } from "./student-leaderboard-client";
import { requireRole } from "@/lib/dal";
import { requireBatchStudent } from "@/lib/member";
import { Role } from "@/lib/enums";

export const dynamic = 'force-dynamic';

export default async function StudentLeaderboardPage() {
  const user = await requireRole([Role.STUDENT]);
  await requireBatchStudent(user.id);

  return <StudentLeaderboardClient />;
}

