import type { ReactNode } from "react";
import { requireRole } from "@/lib/dal";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ROLE_LABEL } from "@/lib/constants";
import { Role } from "@/lib/enums";
import { MandatoryFeedbackModal } from "@/components/student/mandatory-feedback-modal";
import { ClassroomRejoinBar } from "@/components/classroom/rejoin-bar";

export default async function StudentLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await requireRole([Role.STUDENT]);

  return (
    <DashboardShell
      role={Role.STUDENT}
      roleLabel={ROLE_LABEL.STUDENT}
      userName={user.name}
      userEmail={user.email}
      hasBatch={user.hasBatch}
    >
      {user.hasBatch && <MandatoryFeedbackModal />}
      {user.hasBatch && <ClassroomRejoinBar role="student" />}
      {children}
    </DashboardShell>
  );
}

