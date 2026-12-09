import Link from "next/link";
import { Award, LockKeyhole } from "lucide-react";
import { requireRole } from "@/lib/dal";
import { requireBatchStudent } from "@/lib/member";
import { Role } from "@/lib/enums";
import { prisma } from "@/lib/prisma";
import { SYLLABUS_MAP, type BatchLevel } from "@/lib/syllabus";
import { certificateEligibility } from "@/lib/certificates/eligibility";
import { certificateSerial } from "@/lib/certificates/serial";
import { generateCertificate } from "./actions";

export const dynamic = "force-dynamic";
export default async function CertificatesPage() {
  const user = await requireRole([Role.STUDENT]);
  await requireBatchStudent(user.id);
  const student = await prisma.studentProfile.findUnique({ where: { userId: user.id }, select: { id: true, enrollments: { include: { batch: { include: { assignments: { select: { studentStatuses: { where: { student: { userId: user.id } }, select: { status: true } } } } } } } } } });
  if (!student) return <p>Student profile not found.</p>;
  const [attendance, issued] = await Promise.all([
    prisma.attendanceRecord.findMany({ where: { studentProfileId: student.id, status: "PRESENT" }, select: { classLog: { select: { batchId: true } } } }),
    prisma.studentCertificate.findMany({ where: { studentProfileId: student.id }, select: { id: true, certificateNumber: true } }),
  ]);
  return <div className="mx-auto max-w-6xl space-y-7 pb-12"><div className="rounded-3xl border border-amber-500/25 bg-gradient-to-br from-slate-900 to-amber-950 p-8 text-white"><Award className="mb-4 h-10 w-10 text-amber-400" /><h1 className="text-3xl font-bold">My Certificates</h1><p className="mt-2 text-slate-300">Attend at least 75% of your fixed course classes and complete all assignments to unlock your certificate.</p></div><h2 className="text-xl font-bold">Your enrolled batches</h2>{student.enrollments.length === 0 ? <p>You are not enrolled in a batch yet.</p> : <div className="grid gap-5 lg:grid-cols-2">{student.enrollments.map(({ batch }) => {
    const syllabus = batch.level ? SYLLABUS_MAP[batch.level as BatchLevel] : undefined;
    const totalClasses = syllabus ? Math.max(1, syllabus.lectures - (batch.startSession ?? 1) + 1) : null;
    const attendedClasses = attendance.filter(a => a.classLog.batchId === batch.id).length;
    const completedAssignments = batch.assignments.filter(a => a.studentStatuses.some(s => s.status === "COMPLETED")).length;
    const progress = certificateEligibility({ totalClasses, attendedClasses, totalAssignments: batch.assignments.length, completedAssignments });
    const certificate = issued.find(c => c.certificateNumber === certificateSerial(student.id, batch.id));
    return <article key={batch.id} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900"><div className="flex items-start justify-between gap-3"><div><p className="text-xs font-bold text-amber-600">{batch.code}</p><h3 className="mt-1 text-xl font-bold">{batch.name}</h3></div><span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">{certificate ? "Issued" : progress.eligible ? "Requirements met" : "In progress"}</span></div><div className="mt-6 space-y-5"><div><div className="mb-2 flex justify-between text-sm"><span>Classes attended</span><span>{attendedClasses} / {totalClasses ?? "Not set"}</span></div><div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-full rounded-full bg-amber-500" style={{ width: `${progress.attendancePercent}%` }} /></div><p className="mt-2 text-xs text-slate-500">{progress.requiredClasses === null ? "A fixed course length is needed." : `Attend at least ${progress.requiredClasses} classes to reach 75%.`}</p></div><div><div className="mb-2 flex justify-between text-sm"><span>Assignments completed</span><span>{completedAssignments} / {batch.assignments.length}</span></div><div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${batch.assignments.length ? completedAssignments / batch.assignments.length * 100 : 100}%` }} /></div></div></div>{certificate ? <Link href={`/student/certificates/${certificate.id}`} className="mt-6 block rounded-xl bg-emerald-600 px-4 py-3 text-center font-semibold text-white">View issued certificate</Link> : progress.eligible ? <form action={generateCertificate.bind(null, batch.id)} className="mt-6"><button className="w-full rounded-xl bg-amber-500 px-4 py-3 font-semibold text-slate-950">Generate certificate</button></form> : <div className="mt-6 flex items-center gap-2 rounded-xl bg-slate-100 p-3 text-sm text-slate-600 dark:bg-slate-800 dark:text-slate-300"><LockKeyhole className="h-4 w-4" />Certificate locked until requirements are met.</div>}<Link href="/student/assignments" className="mt-4 inline-block text-sm font-semibold text-amber-600">View assignments →</Link></article>;
  })}</div>}</div>;
}
