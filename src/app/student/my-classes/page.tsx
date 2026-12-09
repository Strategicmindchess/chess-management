import { requireRole } from "@/lib/dal";
import { requireBatchStudent } from "@/lib/member";
import { Role } from "@/lib/enums";
import { StudentMyClassesClient } from "./student-my-classes-client";

export const dynamic = "force-dynamic";

export default async function StudentMyClassesPage() {
  const user = await requireRole([Role.STUDENT]);
  await requireBatchStudent(user.id);
  return <StudentMyClassesClient />;
}

