import Link from "next/link";
import type { Metadata } from "next";
import { requireRole } from "@/lib/dal";
import { prisma } from "@/lib/prisma";
import { Role } from "@/lib/enums";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { CreateUserButton } from "@/components/admin/create-user-dialog";
import { UsersTable } from "@/components/admin/users-table";

export const metadata: Metadata = { title: "Coaches & Students · SMC CRM" };

const TABS = [
  { label: "All", value: "ALL" as const },
  { label: "Coordinators", value: Role.COORDINATOR },
  { label: "Coaches", value: Role.TEACHER },
  { label: "Students", value: Role.STUDENT },
  { label: "New Members", value: "MEMBER" as const },
];

export default async function AdminUsersPage({
  searchParams,
}: {
  searchParams: Promise<{ role?: string; page?: string; query?: string }>;
}) {
  await requireRole([Role.ADMIN]);

  const { role, page, query: rawQuery } = await searchParams;
  const query = typeof rawQuery === "string" ? rawQuery.trim().slice(0, 120) : "";
  const activeTab =
    role === Role.COORDINATOR || role === Role.TEACHER || role === Role.STUDENT || role === "MEMBER" ? role : "ALL";
  const memberView = activeTab === "MEMBER";

  const parsedPage = Number(page || "1");
  const requestedPage = Number.isSafeInteger(parsedPage) && parsedPage > 0 ? parsedPage : 1;
  const take = 20;

  // A student counts as a student only once enrolled in a batch; sign-ups
  // without a batch are members and are listed only under "New Members".
  const enrolled = { studentProfile: { is: { enrollments: { some: {} } } } };
  const whereClause: import("@/generated/prisma/client").Prisma.UserWhereInput =
    activeTab === "ALL"
      ? { emailVerified: true, OR: [{ role: { in: [Role.TEACHER, Role.COORDINATOR] } }, { role: Role.STUDENT, ...enrolled }] }
      : activeTab === Role.STUDENT
        ? { role: Role.STUDENT, emailVerified: true, ...enrolled }
        : { role: memberView ? Role.STUDENT : activeTab, emailVerified: true };

  if (memberView) {
    whereClause.OR = [
      { studentProfile: { is: null } },
      { studentProfile: { is: { enrollments: { none: {} } } } },
    ];
  }

  if (query) {
    whereClause.AND = [{ OR: [
      { name: { contains: query, mode: "insensitive" } },
      { email: { contains: query, mode: "insensitive" } },
    ] }];
  }

  const totalUsers = await prisma.user.count({ where: whereClause });
  const totalPages = Math.ceil(totalUsers / take);
  const currentPage = Math.min(requestedPage, Math.max(1, totalPages));
  const usersData = await prisma.user.findMany({
      where: whereClause,
      orderBy: memberView ? [{ createdAt: "desc" }, { id: "desc" }] : [{ isActive: "desc" }, { name: "asc" }, { id: "asc" }],
      take,
      skip: (currentPage - 1) * take,
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        isActive: true,
        createdAt: true,
        studentProfile: { select: { city: true, chessComRating: true, lichessRating: true } },
        coachProfile: { select: { city: true, bio: true, experience: true, chessComRating: true, lichessRating: true } },
      },
    });

  const users = usersData.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    phone: u.phone,
    role: u.role,
    isActive: u.isActive,
    registeredAt: u.createdAt.toISOString(),
    city: u.studentProfile?.city || u.coachProfile?.city || null,
    chessComRating: u.studentProfile?.chessComRating ?? u.coachProfile?.chessComRating ?? null,
    lichessRating: u.studentProfile?.lichessRating ?? u.coachProfile?.lichessRating ?? null,
    bio: u.coachProfile?.bio ?? null,
    experience: u.coachProfile?.experience ?? null,
  }));


  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-white">
            Coaches & Students
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Manage coaches, coordinators and students.
          </p>
        </div>
        <CreateUserButton />
      </div>

      <Card>
        <div className="flex gap-1 overflow-x-auto border-b border-slate-100 dark:border-slate-800 px-3 pt-3">
          {TABS.map((tab) => {
            const href =
              tab.value === "ALL"
                ? "/admin/users"
                : `/admin/users?role=${tab.value}`;
            const isActive = activeTab === tab.value;

            return (
              <Link
                key={tab.value}
                href={href}
                className={cn(
                  "rounded-t-lg border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap",
                  isActive
                    ? "border-brand-600 text-brand-700 dark:border-brand-500 dark:text-brand-400"
                    : "border-transparent text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-300",
                )}
              >
                {tab.label}
              </Link>
            );
          })}
        </div>
        <div className="p-0">
          {memberView && <p className="border-b border-slate-100 px-5 py-3 text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400">{totalUsers} verified members awaiting batch enrollment · Newest registrations first</p>}
          <UsersTable
            key={activeTab}
            users={users} 
            memberView={memberView}
            currentPage={currentPage}
            totalPages={totalPages}
            searchParams={{ ...(activeTab !== "ALL" ? { role: activeTab } : {}), ...(query ? { query } : {}) }}
          />
        </div>
      </Card>
    </div>
  );
}

