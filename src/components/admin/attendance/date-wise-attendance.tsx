import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/dal";
import { Role } from "@/lib/enums";
import { formatISTDate, isClassPast } from "@/lib/timezone";
import { AdminSessionAttendanceButton } from "@/components/admin/admin-session-attendance-button";

export async function DateWiseAttendance({ date, status }: { date?: string; status?: string }) {
  await requireRole([Role.ADMIN]);
  const validDate = date && /^2026-11-(0[1-9]|[12][0-9]|30)$/.test(date);
  const selectedDate = validDate ? date : "2026-11-30";
  const start = new Date(`${selectedDate}T00:00:00+05:30`);
  const end = new Date(start.getTime() + 86400000);
  const classes = await prisma.classInstance.findMany({
    where: { date: { gte: start, lt: end } },
    select: {
      id: true, date: true, startTime: true, endTime: true, status: true, classLogId: true,
      coach: { select: { user: { select: { name: true } } } },
      batch: { select: { id: true, name: true, code: true,
        coach: { select: { user: { select: { name: true } } } },
        students: { select: { student: { select: { id: true, user: { select: { name: true } } } } } }
      } }
    },
    orderBy: [{ startTime: "asc" }, { id: "asc" }]
  });
  const isPending = (session: typeof classes[number]) => session.status !== "CANCELLED" && !session.classLogId;
  const pendingCount = classes.filter(isPending).length;
  const markedCount = classes.filter(session => session.classLogId).length;
  const filter = status === "pending" || status === "marked" ? status : "all";
  const visible = classes.filter(session => filter === "pending" ? isPending(session) : filter === "marked" ? Boolean(session.classLogId) : true);
  return <section className="space-y-4">
    <div><h2 className="text-xl font-bold text-slate-900 dark:text-white">Session Attendance</h2>
      <p className="text-sm text-slate-500 dark:text-slate-400">Select a November date to view its classes and record attendance.</p></div>
    <form className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 p-4 dark:border-slate-800">
      <label className="space-y-1 text-sm"><span className="block">Class date (IST)</span><input key={selectedDate} type="date" name="date" defaultValue={selectedDate} min="2026-11-01" max="2026-11-30" className="rounded-lg border border-slate-300 bg-transparent p-2 dark:border-slate-700" /></label>
      <input type="hidden" name="status" value={filter} />
      <button className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white">Show classes</button>
    </form>
    <div className="flex flex-wrap gap-2">
      {([['all', 'All', classes.length], ['pending', 'Pending', pendingCount], ['marked', 'Marked', markedCount]] as const).map(([value, label, count]) => <Link key={value} href={`?date=${selectedDate}&status=${value}`} className={`rounded-lg px-4 py-2 text-sm ${filter === value ? 'bg-indigo-600 text-white' : 'bg-slate-100 dark:bg-slate-800'}`}>{label} ({count})</Link>)}
    </div>
    <p className="text-sm font-medium">{formatISTDate(start, "dd MMM yyyy")} — {visible.length} classes</p>
    <div className="space-y-3">
      {visible.map(session => <article key={session.id} className="flex flex-col gap-4 rounded-xl border border-slate-200 p-4 dark:border-slate-800 sm:flex-row sm:justify-between">
        <div className="space-y-1">
          <Link href={`/admin/attendance/batch/${session.batch.id}`} className="font-semibold text-indigo-600 dark:text-indigo-400">{session.batch.name} ({session.batch.code})</Link>
          <p className="text-sm">{session.startTime} – {session.endTime} IST</p>
          <p className="text-sm text-slate-500">Coach: {session.coach?.user.name ?? session.batch.coach?.user.name ?? "Unassigned"}</p>
        </div>
        <div className="space-y-2">
          <span className={`inline-block rounded-full px-3 py-1 text-xs font-semibold ${session.status === 'CANCELLED' ? 'bg-slate-100 text-slate-600' : session.classLogId ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-800'}`}>{session.status === 'CANCELLED' ? 'Cancelled' : session.classLogId ? 'Marked' : 'Pending'}</span>
          {isPending(session) && (session.status === "COMPLETED" ? <p className="text-xs text-amber-600">Completed session has no log; review required.</p> : !isClassPast(session.date, session.endTime) ? <p className="text-xs text-slate-500">Available after class ends.</p> : session.coach || session.batch.coach ? <AdminSessionAttendanceButton instanceId={session.id} marked={false} students={session.batch.students.map(({ student }) => ({ id: student.id, name: student.user.name }))} /> : <p className="text-xs text-amber-600">Assign a coach before marking attendance.</p>)}
        </div>
      </article>)}
      {visible.length === 0 && <p className="rounded-xl border border-slate-200 p-6 text-sm text-slate-500 dark:border-slate-800">No {filter === 'all' ? '' : `${filter} `}classes for this date.</p>}
    </div>
  </section>;
}
