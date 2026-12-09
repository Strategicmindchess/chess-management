"use server";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/dal";
import { Role } from "@/lib/enums";
import { prisma } from "@/lib/prisma";
import { SYLLABUS_MAP, type BatchLevel } from "@/lib/syllabus";
import { certificateEligibility } from "@/lib/certificates/eligibility";
import { certificateSerial } from "@/lib/certificates/serial";

export async function generateCertificate(batchId: string) {
  const user = await requireRole([Role.STUDENT]);
  const enrollment = await prisma.batchStudent.findFirst({ where: { batchId, student: { userId: user.id } }, include: { student: true, batch: { include: { assignments: { select: { studentStatuses: { where: { student: { userId: user.id } }, select: { status: true } } } } } } } });
  if (!enrollment) throw new Error("Batch enrollment not found.");
  const { student, batch } = enrollment;
  const serial = certificateSerial(student.id, batch.id);
  const existing = await prisma.studentCertificate.findUnique({ where: { certificateNumber: serial }, select: { id: true } });
  if (existing) redirect(`/student/certificates/${existing.id}`);
  const syllabus = batch.level ? SYLLABUS_MAP[batch.level as BatchLevel] : undefined;
  const totalClasses = syllabus ? Math.max(1, syllabus.lectures - (batch.startSession ?? 1) + 1) : null;
  const attendedClasses = await prisma.attendanceRecord.count({ where: { studentProfileId: student.id, status: "PRESENT", classLog: { batchId } } });
  const completedAssignments = batch.assignments.filter(a => a.studentStatuses.some(s => s.status === "COMPLETED")).length;
  if (!certificateEligibility({ totalClasses, attendedClasses, totalAssignments: batch.assignments.length, completedAssignments }).eligible) throw new Error("Certificate requirements have not been met.");
  const certificate = await prisma.studentCertificate.upsert({ where: { certificateNumber: serial }, update: {}, create: { studentProfileId: student.id, title: `${batch.name} — Course Completion`, category: "COURSE_COMPLETION", certificateNumber: serial }, select: { id: true } });
  redirect(`/student/certificates/${certificate.id}`);
}
