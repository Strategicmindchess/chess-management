import { demoMetrics } from "@/services/demo-metrics";
import Link from "next/link";
import { formatInTimeZone } from "date-fns-tz";
import { requireRole } from "@/lib/dal";
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import {
  connections,
  conversions,
  dateRange,
  label,
  zone,
} from "@/lib/session-rules";
import { Schedule, SessionForm } from "./forms";

export type Filters = {
  period?: string;
  from?: string;
  to?: string;
  view?: string;
  page?: string;
  coach?: string;
};
const card =
  "rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900";

async function Metrics({
  range,
  coach,
}: {
  range: ReturnType<typeof dateRange>;
  coach: string;
}) {
  const counts = await demoMetrics(range, coach);
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {Object.entries(counts).map(([name, count]) => (
        <div className={card} key={name}>
          <div className="text-2xl font-semibold tabular-nums">
            {String(count)}
          </div>
          <div className="text-slate-500 dark:text-slate-300">{name}</div>
        </div>
      ))}
    </div>
  );
}

export async function SessionBoard({
  demo,
  filters,
}: {
  demo: boolean;
  filters: Filters;
}) {
  const user = await requireRole(
    demo
      ? ["ADMIN", "COORDINATOR", "TEACHER", "STUDENT"]
      : ["ADMIN", "TEACHER"],
  );
  const admin = user.role === "ADMIN",
    student = user.role === "STUDENT",
    coach = user.role === "TEACHER";
  const review = demo && (admin || user.role === "COORDINATOR");
  const period = String(filters.period ?? "all");
  const range = dateRange(
    period,
    String(filters.from ?? ""),
    String(filters.to ?? ""),
  );
  const coachEmail = review
    ? String(filters.coach ?? "")
        .trim()
        .toLowerCase()
        .slice(0, 254)
    : "";
  const history = filters.view === "history";
  const all = filters.view === "all" || (!filters.view && review);
  const page = Math.min(
    100000,
    Math.max(1, Math.trunc(Number(filters.page)) || 1),
  );
  const where: Prisma.PortalSessionWhereInput = {
    kind: demo ? "DEMO" : { in: ["COVER_UP", "MASTERCLASS"] },
    scheduledAt: range,
    coach: coach
      ? { userId: user.id }
      : coachEmail
        ? { user: { email: coachEmail } }
        : undefined,
    participants: student ? { some: { studentId: user.id } } : undefined,
    ...(!all &&
      (history
        ? {
            OR: [
              { completedAt: { not: null } },
              { connection: "DEMO_NOT_HELD" },
            ],
          }
        : {
            completedAt: null,
            OR: [
              { connection: null },
              { connection: { not: "DEMO_NOT_HELD" } },
            ],
          })),
  };
  const rows = await prisma.portalSession.findMany({
    where,
    orderBy: [{ scheduledAt: history || all ? "desc" : "asc" }, { id: "desc" }],
    skip: (page - 1) * 15,
    take: 16,
    select: {
      id: true,
      title: true,
      kind: true,
      scheduledAt: true,
      duration: true,
      meetingLink: true,
      completedAt: true,
      coach: { select: { user: { select: { name: true } } } },
      participants: {
        where: student ? { studentId: user.id } : undefined,
        take: 100,
        orderBy: { studentId: "asc" },
        select: {
          studentId: true,
          present: true,
          student: { select: { name: true } },
        },
      },
      notes: !student,
      lead: !student,
      leadContact: review,
      feedback: !student,
      attendance: !student,
      feedbackLocked: !student,
      connection: true,
      conversion: !student,
      head: review && { select: { email: true } },
      version: true,
      payoutAmount: admin || coach,
      payoutStatus: admin || coach,
      fee: admin,
    },
  });
  const href = (n: number) =>
    "?" + new URLSearchParams({ ...filters, page: String(n) });
  return (
    <section className="space-y-5 text-sm text-slate-900 dark:text-slate-100 [&_label]:grid [&_label]:gap-1.5 [&_input]:min-w-0 [&_input]:rounded-lg [&_input]:border [&_input]:p-2 [&_select]:rounded-lg [&_select]:border [&_select]:p-2 [&_textarea]:rounded-lg [&_textarea]:border [&_textarea]:p-2 dark:[&_select]:bg-slate-800">
      <h1 className="text-2xl font-bold">
        {demo
          ? review
            ? "Demo Management"
            : "My Demos"
          : "Cover-up & Masterclass"}
      </h1>
      {admin && <Schedule demo={demo} />}
      <form className="flex flex-wrap items-end gap-3">
        <label>
          Sessions
          <select
            name="view"
            defaultValue={all ? "all" : history ? "history" : "active"}
          >
            <option value="active">Active</option>
            <option value="history">
              {review ? "History & feedback" : "History"}
            </option>
            <option value="all">All sessions</option>
          </select>
        </label>
        <label>
          Period (IST)
          <select name="period" defaultValue={period}>
            <option value="all">All dates</option>
            <option value="day">Today</option>
            <option value="week">This week</option>
            <option value="month">This month</option>
            <option value="custom">Custom range</option>
          </select>
        </label>
        <label>
          Custom from
          <input type="date" name="from" defaultValue={filters.from} />
        </label>
        <label>
          Through
          <input type="date" name="to" defaultValue={filters.to} />
        </label>
        {review && (
          <label>
            Coach email
            <input type="email" name="coach" defaultValue={coachEmail} />
          </label>
        )}
        <button className="rounded-lg bg-brand-600 px-5 py-2 text-white">
          Apply
        </button>
      </form>
      {period === "custom" && !range && (
        <p role="alert">
          Choose a valid start and end date. Showing all dates.
        </p>
      )}
      {review && <Metrics range={range} coach={coachEmail} />}
      {!rows.length && (
        <div className={card}>No sessions match these filters.</div>
      )}
      {rows.slice(0, 15).map((row) => {
        const done = !!row.completedAt;
        const heldOff = row.connection === "DEMO_NOT_HELD";
        return (
          <article
            key={row.id + "-" + row.version}
            className={card + " space-y-3"}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-brand-600">
                  {label(row.kind)} ·{" "}
                  {heldOff ? "Not held" : done ? "Completed" : "Scheduled"}
                </p>
                <h2 className="mt-1 text-lg font-semibold">
                  {row.title}
                  {demo &&
                    !student &&
                    " · " + (row.lead || row.participants[0]?.student.name)}
                </h2>
                <p>
                  {formatInTimeZone(
                    row.scheduledAt,
                    zone,
                    "EEE, d MMM yyyy · h:mm a",
                  )}{" "}
                  IST · {row.duration} min · {row.coach.user.name}
                </p>
              </div>
              {!done && !heldOff && (
                <a
                  href={row.meetingLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-lg border px-4 py-2 font-semibold"
                >
                  Join class ↗
                </a>
              )}
            </div>
            {!student && (
              <>
                {review && row.leadContact && (
                  <p>Lead contact · {row.leadContact}</p>
                )}
                {row.notes && (
                  <p className="whitespace-pre-wrap break-words">{row.notes}</p>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  {(admin || coach) && (
                    <strong>
                      ₹{row.payoutAmount} · {row.payoutStatus}
                    </strong>
                  )}
                  {demo && (
                    <>
                      <span>
                        {row.connection
                          ? label(row.connection)
                          : "Awaiting follow-up"}
                      </span>
                      <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-900">
                        {label(row.conversion)}
                      </span>
                      {done && (
                        <span>
                          {row.attendance ? "Present" : "Absent"}{" "}
                          {row.feedbackLocked && "· Feedback locked"}
                        </span>
                      )}
                    </>
                  )}
                </div>
                {row.feedback && (
                  <p className="whitespace-pre-wrap break-words rounded-lg bg-slate-100 p-3 dark:bg-slate-800">
                    {row.feedback}
                  </p>
                )}
                {review && (
                  <details>
                    <summary className="cursor-pointer font-medium">
                      Connection & conversion
                    </summary>
                    <SessionForm
                      action="review"
                      id={row.id}
                      version={row.version}
                    >
                      <label>
                        Connection
                        <select
                          name="connection"
                          defaultValue={row.connection ?? ""}
                        >
                          <option value="">Unassigned</option>
                          {connections.map((c) => (
                            <option key={c} value={c}>
                              {label(c)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        Responsible head email
                        <input
                          type="email"
                          name="head"
                          defaultValue={row.head?.email}
                        />
                      </label>
                      <label>
                        Conversion
                        <select name="conversion" defaultValue={row.conversion}>
                          {conversions.map((c) => (
                            <option key={c} value={c}>
                              {label(c)}
                            </option>
                          ))}
                        </select>
                      </label>
                      {admin && (
                        <label>
                          Demo fee (₹)
                          <input
                            name="fee"
                            type="number"
                            min={0}
                            required
                            defaultValue={row.fee}
                          />
                        </label>
                      )}
                    </SessionForm>
                  </details>
                )}
                {(admin ||
                  (coach && !heldOff && !(demo && row.feedbackLocked))) &&
                  !heldOff && (
                    <details>
                      <summary className="cursor-pointer font-medium">
                        {done
                          ? demo && coach
                            ? "Edit feedback"
                            : "Review / correct attendance"
                          : "Mark attendance"}
                      </summary>
                      <SessionForm
                        action="attendance"
                        id={row.id}
                        version={row.version}
                        feedback={demo ? (row.feedback ?? "") : undefined}
                        attendance={row.attendance}
                        freeze={coach && done}
                      >
                        {!demo &&
                          row.participants.map((p) => (
                            <label key={p.studentId}>
                              {p.student.name}
                              <select
                                name={"mark-" + p.studentId}
                                required
                                defaultValue={
                                  p.present == null
                                    ? ""
                                    : p.present
                                      ? "present"
                                      : "absent"
                                }
                              >
                                <option value="">Choose attendance</option>
                                <option value="present">Present</option>
                                <option value="absent">Absent</option>
                              </select>
                            </label>
                          ))}
                      </SessionForm>
                    </details>
                  )}
              </>
            )}
          </article>
        );
      })}
      <nav className="flex justify-between">
        {page > 1 && <Link href={href(page - 1)}>← Previous</Link>}
        {rows.length > 15 && <Link href={href(page + 1)}>Next →</Link>}
      </nav>
    </section>
  );
}
