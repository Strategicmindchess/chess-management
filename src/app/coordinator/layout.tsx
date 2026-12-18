import type { ReactNode } from "react";
import { requireRole } from "@/lib/dal";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { ROLE_LABEL } from "@/lib/constants";
import { Role } from "@/lib/enums";

export default async function CoordinatorLayout({
  children,
}: {
  children: ReactNode;
}) {
  const user = await requireRole([Role.COORDINATOR]);

  return (
    <DashboardShell
      role={Role.COORDINATOR}
      roleLabel={ROLE_LABEL.COORDINATOR}
      userName={user.name}
      userEmail={user.email}
    >
      {children}
    </DashboardShell>
  );
}
