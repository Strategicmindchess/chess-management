import { requireEnrolledStudent } from "@/lib/dal";
import { requireBatchStudent } from "@/lib/member";
import { StudentMyClassesClient } from "./student-my-classes-client";

export const dynamic = "force-dynamic";

export default async function StudentMyClassesPage() {
  const user = await requireEnrolledStudent();
  await requireBatchStudent(user.id);
  return <StudentMyClassesClient />;
}

