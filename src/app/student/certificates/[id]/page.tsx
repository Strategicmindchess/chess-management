import { notFound } from "next/navigation";
import { requireRole } from "@/lib/dal";
import { Role } from "@/lib/enums";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";
export default async function CertificatePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireRole([Role.STUDENT]);
  const { id } = await params;
  const certificate = await prisma.studentCertificate.findFirst({ where: { id, student: { userId: user.id } }, select: { title: true, certificateNumber: true, issueDate: true, student: { select: { user: { select: { name: true } } } } } });
  if (!certificate) notFound();
  const query = new URLSearchParams({ student: "1", name: certificate.student.user.name, award: certificate.title, serial: certificate.certificateNumber, date: certificate.issueDate.toISOString().slice(0, 10) });
  return <div className="mx-auto max-w-5xl space-y-4"><h1 className="text-2xl font-bold">Your certificate</h1><iframe title="Your course completion certificate" src={`/certificate-generator.html?${query}`} className="h-[1300px] w-full rounded-2xl border border-slate-200 bg-white" /></div>;
}
