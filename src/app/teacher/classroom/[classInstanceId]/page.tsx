import { requireRole } from "@/lib/dal";
import { Role } from "@/lib/enums";
import { ClassroomPage } from "@/components/classroom/classroom-page";

export const dynamic = "force-dynamic";

export default async function CoachClassroomPage({ params }: { params: Promise<{ classInstanceId: string }> }) {
  const user = await requireRole([Role.TEACHER]);
  const { classInstanceId } = await params;
  return <ClassroomPage user={user} classInstanceId={classInstanceId} backHref="/teacher" />;
}
