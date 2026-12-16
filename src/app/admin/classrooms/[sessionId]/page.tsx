import { requireRole } from "@/lib/dal";
import { Role } from "@/lib/enums";
import { ClassroomPage } from "@/components/classroom/classroom-page";

export const dynamic = "force-dynamic";

export default async function AdminClassroomPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const user = await requireRole([Role.ADMIN]);
  const { sessionId } = await params;
  return <ClassroomPage user={user} sessionId={sessionId} backHref="/admin/classrooms" />;
}
