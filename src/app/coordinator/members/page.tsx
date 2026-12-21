import type { Metadata } from "next";
import { requireRole } from "@/lib/dal";
import { prisma } from "@/lib/prisma";
import { Role } from "@/lib/enums";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/empty-state";
import { CreateUserButton } from "@/components/admin/create-user-dialog";
import { MEMBER_WHERE } from "@/lib/members";

export const metadata: Metadata = { title: "Members · SMC CRM" };

export default async function CoordinatorMembersPage() {
  await requireRole([Role.COORDINATOR]);

  const members = await prisma.user.findMany({
    where: MEMBER_WHERE,
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 200,
    select: { id: true, name: true, email: true, phone: true, isActive: true, createdAt: true },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white">Members</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {members.length} signed-up students waiting for a batch · Add a member for a walk-in or phone lead.
          </p>
        </div>
        <CreateUserButton fixedRole="STUDENT" label="Add member" />
      </div>

      <Card>
        {members.length === 0 ? (
          <EmptyState title="No members yet" description="New sign-ups without a batch will appear here." />
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {members.map((m) => (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 text-sm">
                <div>
                  <p className="font-semibold text-slate-900 dark:text-white">{m.name}</p>
                  <p className="text-slate-500 dark:text-slate-400">
                    {m.email} {m.phone ? "· " + m.phone : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-slate-500 dark:text-slate-400">
                    Joined{" "}
                    {m.createdAt.toLocaleDateString("en-IN", {
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                      timeZone: "Asia/Kolkata",
                    })}
                  </span>
                  <Badge variant={m.isActive ? "success" : "neutral"}>{m.isActive ? "Active" : "Inactive"}</Badge>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
