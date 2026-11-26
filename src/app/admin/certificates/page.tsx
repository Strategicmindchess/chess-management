import { requireRole } from "@/lib/dal";
import { prisma } from "@/lib/prisma";
import { Role } from "@/lib/enums";
import { CertificateStudioClient } from "@/components/admin/CertificateStudioClient";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Certificate Studio · Strategic Mind Chess",
  description: "Official SMC Course Completion and Milestone Certificate Studio",
};

export const dynamic = "force-dynamic";

interface Props {
  searchParams: Promise<{ student?: string; serial?: string }>;
}

export default async function AdminCertificateStudioPage({ searchParams }: Props) {
  await requireRole([Role.ADMIN]);
  const { student } = await searchParams;

  const [studentsData, recentCertsData] = await Promise.all([
    prisma.studentProfile.findMany({
      where: { user: { isActive: true } },
      select: {
        id: true,
        user: { select: { name: true, email: true } },
        enrollments: {
          take: 1,
          include: {
            batch: { select: { name: true, code: true } },
          },
        },
      },
      orderBy: { user: { name: "asc" } },
      take: 200,
    }),
    prisma.studentCertificate.findMany({
      take: 25,
      orderBy: { createdAt: "desc" },
      include: {
        student: {
          include: {
            user: { select: { name: true } },
          },
        },
      },
    }),
  ]);

  const students = studentsData.map((s) => ({
    id: s.id,
    name: s.user.name,
    email: s.user.email,
    batchName: s.enrollments[0]?.batch?.name || null,
    batchCode: s.enrollments[0]?.batch?.code || null,
  }));

  const recentCertificates = recentCertsData.map((c) => ({
    id: c.id,
    studentName: c.student.user.name,
    title: c.title,
    certificateNumber: c.certificateNumber,
    issueDate: c.issueDate.toISOString().split("T")[0],
    category: c.category,
  }));

  return (
    <div className="max-w-7xl mx-auto space-y-6 pb-12">
      <CertificateStudioClient
        students={students}
        recentCertificates={recentCertificates}
        initialStudentName={student || (students[0]?.name ?? "Aarav Sharma")}
      />
    </div>
  );
}
