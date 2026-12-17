"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ClipboardList, ExternalLink, RefreshCw } from "lucide-react";
import { getAssignmentReportAction } from "@/actions/classroom-actions";
import { Btn, Card, Chip, Empty, type State } from "./ui";

type Report = Extract<Awaited<ReturnType<typeof getAssignmentReportAction>>, { ok: true }>["data"];

const LEVEL = {
  FULLY_DONE: { text: "Done", tone: "green" as const },
  HALF_DONE: { text: "Half done", tone: "gold" as const },
  NOT_DONE: { text: "Pending", tone: "red" as const },
};

function Bar({ percent }: { percent: number }) {
  const color = percent >= 75 ? "#1f9d4c" : percent >= 40 ? "#e7a321" : "#d9342b";
  return (
    <span className="flex items-center gap-2">
      <span className="h-2 w-full min-w-[60px] overflow-hidden rounded-full bg-[#efe5d7]">
        <span className="block h-full rounded-full" style={{ width: `${percent}%`, background: color }} />
      </span>
      <span className="w-10 shrink-0 text-right text-[13px] font-bold tabular-nums text-[#1a1714]">{percent}%</span>
    </span>
  );
}

/** Read-only assignment progress for this batch (a student sees only their own). Loads when the tab is opened. */
export function AssignmentReport({ state, active }: { state: State; active: boolean }) {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const manage = state.viewer.canManage;

  const load = useCallback(async () => {
    setLoading(true);
    const res = await getAssignmentReportAction(state.session.id);
    setLoading(false);
    if (res.ok) {
      setReport(res.data);
      setError(null);
    } else setError(res.error);
  }, [state.session.id]);

  useEffect(() => {
    if (active && !report && !loading) void load();
  }, [active, report, loading, load]);

  if (!report) {
    return error ? <Empty icon={<ClipboardList className="h-10 w-10" />} title="Couldn't load the report" text={error} /> : <p className="py-10 text-center text-[14px] text-[#7a6e62]">Loading assignments…</p>;
  }
  if (report.total === 0) {
    return <Empty icon={<ClipboardList className="h-10 w-10" />} title="No assignments yet" text="Assignments released to this batch will show up here." />;
  }

  const refreshBtn = (
    <Btn tone="ghost" className="!min-h-9" onClick={() => void load()} disabled={loading}>
      <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh
    </Btn>
  );

  if (!manage) {
    const me = report.students[0];
    return (
      <div className="space-y-4">
        <Card title="My assignments" icon={<ClipboardList className="h-5 w-5 text-[#a87412]" />} right={refreshBtn}>
          {me && <Bar percent={me.percent} />}
          <p className="mt-2 text-[13px] text-[#4a4038]">
            {me?.done ?? 0} done · {me?.half ?? 0} half done · {me?.pending ?? 0} pending — update them on the{" "}
            <Link href="/student/assignments" className="font-semibold text-[#a87412] hover:underline">Assignments page</Link>.
          </p>
        </Card>
        <Card title="Released to your batch">
          <ul className="divide-y divide-[#efe5d7]">
            {report.assignments.map((a) => {
              const l = LEVEL[(a.mine ?? "NOT_DONE") as keyof typeof LEVEL];
              return (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-semibold text-[#1a1714]">{a.title}</span>
                    <span className="text-[12px] text-[#7a6e62]">
                      {a.type}{a.lectureNumber ? ` · Lecture ${a.lectureNumber}` : ""}{a.dueDate ? ` · due ${new Date(a.dueDate).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : ""}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <Chip tone={l.tone}>{l.text}</Chip>
                    {a.url && (
                      <a href={a.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[13px] font-semibold text-[#a87412] hover:underline">
                        Open <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="smc-card !rounded-[20px] p-4">
          <p className="text-[12px] font-semibold text-[#7a6e62]">Released</p>
          <p className="text-[26px] font-bold text-[#1a1714]">{report.total}</p>
        </div>
        <div className="smc-card !rounded-[20px] p-4">
          <p className="text-[12px] font-semibold text-[#7a6e62]">Class average</p>
          <p className="text-[26px] font-bold text-[#1a1714]">{report.classAverage}%</p>
        </div>
        <div className="smc-card col-span-2 !rounded-[20px] p-4 sm:col-span-1">
          <p className="text-[12px] font-semibold text-[#7a6e62]">All done</p>
          <p className="text-[26px] font-bold text-[#1a1714]">
            {report.students.filter((s) => s.pending === 0 && s.half === 0).length} / {report.students.length}
          </p>
        </div>
      </div>

      <Card title="Students" icon={<ClipboardList className="h-5 w-5 text-[#a87412]" />} right={refreshBtn}>
        <div className="-mx-2 overflow-x-auto">
          <table className="w-full min-w-[480px] text-left text-[14px]">
            <thead>
              <tr className="text-[12px] text-[#7a6e62]">
                <th className="px-2 py-2 font-semibold">Student</th>
                <th className="w-[38%] px-2 py-2 font-semibold">Progress</th>
                <th className="px-2 py-2 text-center font-semibold">Done</th>
                <th className="px-2 py-2 text-center font-semibold">Half</th>
                <th className="px-2 py-2 text-center font-semibold">Pending</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#efe5d7]">
              {report.students.map((s) => (
                <tr key={s.studentProfileId}>
                  <td className="px-2 py-2.5 font-semibold text-[#1a1714]">{s.name}</td>
                  <td className="px-2 py-2.5"><Bar percent={s.percent} /></td>
                  <td className="px-2 py-2.5 text-center text-[#17692f]">{s.done}</td>
                  <td className="px-2 py-2.5 text-center text-[#7a581f]">{s.half}</td>
                  <td className="px-2 py-2.5 text-center text-[#a1281b]">{s.pending}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title="Assignments">
        <ul className="divide-y divide-[#efe5d7]">
          {report.assignments.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-semibold text-[#1a1714]">{a.title}</span>
                <span className="text-[12px] text-[#7a6e62]">{a.type}{a.lectureNumber ? ` · Lecture ${a.lectureNumber}` : ""}</span>
              </span>
              <span className="text-[13px] text-[#4a4038]">
                <b className="text-[#17692f]">{a.done}</b> done · <b className="text-[#7a581f]">{a.half}</b> half · of {report.students.length}
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
