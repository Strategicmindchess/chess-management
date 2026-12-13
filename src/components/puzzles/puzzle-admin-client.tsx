"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download, Loader2, Search } from "lucide-react";
import type {
  getAuditLog,
  getBatchReport,
  getDifficultyReport,
  getMonthlyReport,
  getOverview,
  getStudentReport,
} from "@/lib/puzzles/admin-analytics";
import type { PuzzleSettingsData } from "@/lib/puzzles/service";
import { COMPLEXITY_KEYS, COMPLEXITY_LABELS, formatPoints } from "@/lib/puzzles/config";
import {
  correctPuzzleScoreAction,
  findPuzzleAction,
  overridePuzzleClassAction,
  savePuzzleSettingsAction,
} from "@/actions/puzzle-actions";
import type { PuzzleComplexity } from "@/generated/prisma/enums";

type A<T extends (...args: never[]) => unknown> = Awaited<ReturnType<T>>;

const TABS = [
  { key: "overview", label: "Overview" },
  { key: "monthly", label: "Monthly Report" },
  { key: "difficulty", label: "Difficulty" },
  { key: "students", label: "Students" },
  { key: "batches", label: "Batches" },
  { key: "controls", label: "Controls" },
] as const;

function monthLabel(key: string) {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
}

export function PuzzleAdminClient(props: {
  tab: string;
  scope: string;
  settings: PuzzleSettingsData;
  overview: A<typeof getOverview>;
  monthly: A<typeof getMonthlyReport> | null;
  difficulty: A<typeof getDifficultyReport> | null;
  students: A<typeof getStudentReport> | null;
  batches: A<typeof getBatchReport> | null;
  audit: A<typeof getAuditLog> | null;
}) {
  const { tab, scope, overview } = props;
  const router = useRouter();
  const href = (t: string, s = scope) => `/admin/puzzles?tab=${t}&scope=${s}`;
  const scopeText = scope === "all" ? "All time" : monthLabel(scope);

  const tiles = [
    { label: "Students", value: overview.totalStudents },
    { label: "Active solvers", value: overview.activeSolvers },
    { label: "Attempts", value: overview.attempts },
    { label: "Correct", value: overview.correct },
    { label: "Incorrect", value: overview.incorrect },
    { label: "Accuracy", value: `${overview.accuracy}%` },
    { label: "Points", value: formatPoints(overview.points) },
    { label: "Puzzles in library", value: overview.puzzleCount.toLocaleString("en-IN") },
  ];

  return (
    <div className="space-y-6 pb-10">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="smc-page-title smc-serif text-[30px] font-bold leading-tight sm:text-[40px]">Puzzle Management &amp; Analytics</h1>
          <p className="smc-page-subtitle mt-1 text-[15px] sm:text-[17px]">Puzzle activity, reports and settings for the SMC puzzle system.</p>
        </div>
        {tab !== "controls" && (
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="month"
              value={scope === "all" ? "" : scope}
              onChange={(e) => e.target.value && router.push(href(tab, e.target.value))}
              className="smc-control h-11 rounded-full px-4 text-sm text-[#1a1714]"
              aria-label="Month"
            />
            {tab !== "monthly" && (
              <Link
                href={href(tab, "all")}
                className={`flex h-11 items-center rounded-full px-4 text-sm font-semibold ${scope === "all" ? "smc-btn-gold" : "smc-control text-[#4a4038]"}`}
              >
                All time
              </Link>
            )}
          </div>
        )}
      </div>

      <div className="flex gap-2 overflow-x-auto pb-1">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={href(t.key)}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${tab === t.key ? "smc-btn-gold" : "smc-control text-[#4a4038] hover:text-[#1a1714]"}`}
          >
            {t.label}
          </Link>
        ))}
      </div>

      {tab !== "controls" && (
        <>
          <p className="text-sm font-semibold text-[#7a6e62]">Showing: {tab === "monthly" && scope === "all" ? monthLabel(props.monthly?.month ?? "") : scopeText}</p>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {tiles.map((x) => (
              <div key={x.label} className="smc-card !rounded-2xl p-5">
                <p className="text-[13px] font-semibold text-[#7a6e62]">{x.label}</p>
                <p className="mt-1 text-[26px] font-bold text-[#1a1714]">{x.value}</p>
              </div>
            ))}
          </div>
        </>
      )}

      {(tab === "overview" || tab === "difficulty") && props.difficulty && (
        <Section title="Difficulty-wise" exportReport="difficulty" scope={scope}>
          <Table
            head={["Level", "Rating range", "Base pts", "Puzzles", "Attempts", "Correct", "Incorrect", "Accuracy", "Points"]}
            rows={props.difficulty.map((d) => [
              <span key="l" className="font-semibold">{d.level}{!d.enabled && <span className="ml-1 text-[#a1281b]">(off)</span>}</span>,
              d.ratingRange,
              d.basePoints,
              d.puzzlesAvailable.toLocaleString("en-IN"),
              d.attempts,
              d.correct,
              d.incorrect,
              `${d.accuracy}%`,
              formatPoints(d.points),
            ])}
          />
        </Section>
      )}

      {tab === "monthly" && props.monthly && (
        <>
          <Section title={`Leaderboard — ${monthLabel(props.monthly.month)}`} exportReport="monthly" scope={props.monthly.month}>
            <Table
              head={["#", "Student", "Points", "Unique solves", "Attempts", "Accuracy", "Active days"]}
              rows={props.monthly.leaderboard.map((r) => [
                <span key="r" className="font-bold text-[#a87412]">{r.rank}</span>,
                <span key="n" className="font-semibold">{r.name}</span>,
                formatPoints(r.points),
                r.uniqueSolves,
                r.attempts,
                `${r.accuracy}%`,
                r.activeDays,
              ])}
              empty="No puzzle activity in this month."
            />
          </Section>
          <Section title="Compared with earlier months">
            <Table
              head={["Month", "Active solvers", "Attempts", "Correct", "Accuracy", "Points"]}
              rows={props.monthly.comparison.map((c) => [
                <span key="m" className={`font-semibold ${c.month === props.monthly!.month ? "text-[#a87412]" : ""}`}>{monthLabel(c.month)}</span>,
                c.activeSolvers,
                c.attempts,
                c.correct,
                `${c.accuracy}%`,
                formatPoints(c.points),
              ])}
            />
          </Section>
        </>
      )}

      {tab === "students" && props.students && <StudentsView students={props.students} scope={scope} />}

      {tab === "batches" && props.batches && (
        <Section title="Batch-wise" exportReport="batches" scope={scope}>
          <Table
            head={["Batch", "Students", "Active solvers", "Attempts", "Correct", "Accuracy", "Points", "Avg / student"]}
            rows={props.batches.map((b) => [
              <span key="b" className="font-semibold">{b.batch} <span className="font-normal text-[#7a6e62]">({b.code})</span></span>,
              b.students,
              b.activeSolvers,
              b.attempts,
              b.correct,
              `${b.accuracy}%`,
              formatPoints(b.points),
              formatPoints(b.avgPoints),
            ])}
            empty="No active batches."
          />
        </Section>
      )}

      {tab === "controls" && <Controls settings={props.settings} students={props.students ?? []} audit={props.audit ?? []} />}
    </div>
  );
}

// ─── Building blocks ─────────────────────────────────────────────────────────

function Section({ title, children, exportReport, scope }: { title: string; children: React.ReactNode; exportReport?: string; scope?: string }) {
  return (
    <div className="smc-card p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="smc-serif text-xl font-bold">{title}</h2>
        {exportReport && (
          <div className="flex gap-2">
            {(["csv", "xlsx"] as const).map((f) => (
              <a
                key={f}
                href={`/api/admin/puzzles/export?report=${exportReport}&scope=${scope}&format=${f}`}
                className="smc-control flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-semibold text-[#1a1714] hover:bg-[#f8f1e6]"
              >
                <Download className="h-3.5 w-3.5" /> {f === "csv" ? "CSV" : "Excel"}
              </a>
            ))}
          </div>
        )}
      </div>
      {children}
    </div>
  );
}

function Table({ head, rows, empty = "No data yet." }: { head: string[]; rows: React.ReactNode[][]; empty?: string }) {
  if (rows.length === 0) return <p className="text-[#7a6e62]">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead>
          <tr className="text-left text-[#7a6e62]">
            {head.map((h, i) => (
              <th key={h} className={`pb-2 font-semibold ${i > 1 ? "text-right" : ""}`}>{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-[#efe5d7] text-[#1a1714]">
              {r.map((c, j) => (
                <td key={j} className={`py-2.5 ${j > 1 ? "text-right" : ""}`}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function StudentsView({ students, scope }: { students: A<typeof getStudentReport>; scope: string }) {
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? students.filter((s) => `${s.name} ${s.email} ${s.batches}`.toLowerCase().includes(t)) : students;
  }, [q, students]);
  return (
    <Section title="Student-wise" exportReport="students" scope={scope}>
      <div className="smc-control mb-4 flex max-w-md items-center gap-2 rounded-full px-4">
        <Search className="h-4 w-4 text-[#7a6e62]" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name, email or batch…" className="h-11 w-full bg-transparent text-sm outline-none" />
      </div>
      <Table
        head={["Student", "Batches", "Points", "Unique solves", "Attempts", "Correct", "Accuracy", "Active days"]}
        rows={list.map((s) => [
          <span key="n" className="font-semibold">{s.name}</span>,
          <span key="b" className="text-[#4a4038]">{s.batches || "—"}</span>,
          formatPoints(s.points),
          s.uniqueSolves,
          s.attempts,
          s.correct,
          `${s.accuracy}%`,
          s.activeDays,
        ])}
        empty="No students match."
      />
    </Section>
  );
}

// ─── Controls ────────────────────────────────────────────────────────────────

function Controls({ settings, students, audit }: { settings: PuzzleSettingsData; students: A<typeof getStudentReport>; audit: A<typeof getAuditLog> }) {
  const router = useRouter();
  const [s, setS] = useState<PuzzleSettingsData>(settings);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const save = () =>
    start(async () => {
      const r = await savePuzzleSettingsAction(s);
      setMsg(r.ok ? { ok: true, text: "Settings saved." } : { ok: false, text: r.error });
      if (r.ok) router.refresh();
    });

  const input = "h-10 w-full rounded-lg border border-[#e7dac6] bg-white px-3 text-sm text-[#1a1714] outline-none focus:border-[#e0a43a]";

  return (
    <div className="space-y-6">
      <Section title="System">
        <div className="flex flex-wrap gap-6">
          {([
            ["systemEnabled", "Puzzle system on"],
            ["leaderboardEnabled", "Leaderboard visible to students"],
          ] as const).map(([k, label]) => (
            <label key={k} className="flex cursor-pointer items-center gap-3 text-[15px] font-semibold text-[#1a1714]">
              <input type="checkbox" checked={s[k]} onChange={(e) => setS({ ...s, [k]: e.target.checked })} className="h-5 w-5 accent-[#c8892a]" />
              {label}
            </label>
          ))}
          <label className="flex items-center gap-3 text-[15px] font-semibold text-[#1a1714]">
            Accuracy badge needs at least
            <input
              type="number"
              min={1}
              value={s.minAttemptsForAccuracyBadge}
              onChange={(e) => setS({ ...s, minAttemptsForAccuracyBadge: Number(e.target.value) })}
              className={`${input} !w-20`}
            />
            attempts
          </label>
        </div>
      </Section>

      <Section title="Levels (rating bands and base points)">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[620px] text-sm">
            <thead>
              <tr className="text-left text-[#7a6e62]">
                <th className="pb-2 font-semibold">On</th>
                <th className="pb-2 font-semibold">Name</th>
                <th className="pb-2 font-semibold">Lowest rating</th>
                <th className="pb-2 font-semibold">Highest rating</th>
                <th className="pb-2 font-semibold">Base points</th>
              </tr>
            </thead>
            <tbody>
              {s.levels.map((l, i) => {
                const upd = (patch: Partial<typeof l>) => setS({ ...s, levels: s.levels.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
                return (
                  <tr key={l.key} className="border-t border-[#efe5d7]">
                    <td className="py-2 pr-3">
                      <input type="checkbox" checked={l.enabled} onChange={(e) => upd({ enabled: e.target.checked })} className="h-5 w-5 accent-[#c8892a]" />
                    </td>
                    <td className="py-2 pr-3"><input value={l.label} onChange={(e) => upd({ label: e.target.value })} className={input} /></td>
                    <td className="py-2 pr-3"><input type="number" value={l.minRating} onChange={(e) => upd({ minRating: Number(e.target.value) })} className={input} /></td>
                    <td className="py-2 pr-3"><input type="number" value={l.maxRating} onChange={(e) => upd({ maxRating: Number(e.target.value) })} className={input} /></td>
                    <td className="py-2"><input type="number" step="0.5" min={0} value={l.basePoints} onChange={(e) => upd({ basePoints: Number(e.target.value) })} className={input} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Puzzle type multipliers">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {COMPLEXITY_KEYS.map((k) => (
            <label key={k} className="text-sm font-semibold text-[#1a1714]">
              {COMPLEXITY_LABELS[k]}
              <input
                type="number"
                step="0.05"
                min={0}
                value={s.multipliers[k]}
                onChange={(e) => setS({ ...s, multipliers: { ...s.multipliers, [k]: Number(e.target.value) } })}
                className={`${input} mt-1`}
              />
            </label>
          ))}
        </div>
        <p className="mt-3 text-[13px] text-[#7a6e62]">Points = base points × multiplier. Changes apply to future solves only; points already earned stay as they are.</p>
      </Section>

      <div className="flex items-center gap-4">
        <button type="button" onClick={save} disabled={pending} className="smc-btn-gold flex items-center gap-2 px-6 py-3">
          {pending && <Loader2 className="h-4 w-4 animate-spin" />} Save settings
        </button>
        {msg && <p className={`text-sm font-semibold ${msg.ok ? "text-[#1d7a35]" : "text-[#a1281b]"}`}>{msg.text}</p>}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
        <PuzzleOverride input={input} />
        <ScoreCorrection input={input} students={students} />
      </div>

      <Section title="Audit log">
        {audit.length === 0 ? (
          <p className="text-[#7a6e62]">No changes recorded yet.</p>
        ) : (
          <ul className="divide-y divide-[#efe5d7] text-sm">
            {audit.map((a) => (
              <li key={a.id} className="py-2.5">
                <span className="font-semibold text-[#1a1714]">{a.action.replace(/_/g, " ").toLowerCase()}</span>
                <span className="text-[#7a6e62]"> · {a.actor} · {new Date(a.createdAt).toLocaleString("en-IN")}</span>
                {a.action === "SCORE_CORRECTED" && (
                  <p className="text-[#4a4038]">
                    {String((a.details as Record<string, unknown>).studentName)}: {Number((a.details as Record<string, unknown>).points) > 0 ? "+" : ""}
                    {String((a.details as Record<string, unknown>).points)} pts — {String((a.details as Record<string, unknown>).reason)}
                  </p>
                )}
                {a.action === "PUZZLE_UPDATED" && (
                  <p className="text-[#4a4038]">Puzzle {String((a.details as Record<string, unknown>).puzzleId)}</p>
                )}
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

function PuzzleOverride({ input }: { input: string }) {
  const [id, setId] = useState("");
  const [p, setP] = useState<{ id: string; rating: number; themes: string[]; autoComplexity: PuzzleComplexity; complexityOverride: PuzzleComplexity | null; isActive: boolean } | null>(null);
  const [cls, setCls] = useState<string>("");
  const [active, setActive] = useState(true);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const find = () =>
    start(async () => {
      setMsg(null);
      const r = await findPuzzleAction(id);
      if (!r.ok) return setMsg({ ok: false, text: r.error });
      setP(r.data);
      setCls(r.data.complexityOverride ?? "");
      setActive(r.data.isActive);
    });
  const save = () =>
    start(async () => {
      if (!p) return;
      const r = await overridePuzzleClassAction(p.id, (cls || null) as PuzzleComplexity | null, active);
      setMsg(r.ok ? { ok: true, text: "Puzzle updated." } : { ok: false, text: r.error });
    });

  return (
    <Section title="Puzzle class override">
      <div className="flex gap-2">
        <input value={id} onChange={(e) => setId(e.target.value)} placeholder="Lichess puzzle ID, e.g. 00sHx" className={input} />
        <button type="button" onClick={find} disabled={pending || !id.trim()} className="smc-btn-gold shrink-0 px-5">Find</button>
      </div>
      {p && (
        <div className="mt-4 space-y-3 text-sm">
          <p className="text-[#4a4038]">
            Rating <b className="text-[#1a1714]">{p.rating}</b> · automatic class <b className="text-[#1a1714]">{COMPLEXITY_LABELS[p.autoComplexity]}</b>
          </p>
          <select value={cls} onChange={(e) => setCls(e.target.value)} className={input}>
            <option value="">Use automatic class</option>
            {COMPLEXITY_KEYS.map((k) => (
              <option key={k} value={k}>{COMPLEXITY_LABELS[k]}</option>
            ))}
          </select>
          <label className="flex items-center gap-2 font-semibold text-[#1a1714]">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="h-5 w-5 accent-[#c8892a]" />
            Puzzle can be served to students
          </label>
          <button type="button" onClick={save} disabled={pending} className="smc-btn-gold px-5 py-2.5">Save puzzle</button>
        </div>
      )}
      {msg && <p className={`mt-3 text-sm font-semibold ${msg.ok ? "text-[#1d7a35]" : "text-[#a1281b]"}`}>{msg.text}</p>}
    </Section>
  );
}

function ScoreCorrection({ input, students }: { input: string; students: A<typeof getStudentReport> }) {
  const router = useRouter();
  const [studentId, setStudentId] = useState("");
  const [points, setPoints] = useState("");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();

  const submit = () =>
    start(async () => {
      const r = await correctPuzzleScoreAction(studentId, Number(points), reason);
      setMsg(r.ok ? { ok: true, text: "Correction saved and logged." } : { ok: false, text: r.error });
      if (r.ok) {
        setPoints("");
        setReason("");
        router.refresh();
      }
    });

  return (
    <Section title="Score correction">
      <div className="space-y-3 text-sm">
        <select value={studentId} onChange={(e) => setStudentId(e.target.value)} className={input}>
          <option value="">Choose a student…</option>
          {[...students].sort((a, b) => a.name.localeCompare(b.name)).map((s) => (
            <option key={s.studentProfileId} value={s.studentProfileId}>
              {s.name} — {formatPoints(s.points)} pts
            </option>
          ))}
        </select>
        <input type="number" step="0.1" value={points} onChange={(e) => setPoints(e.target.value)} placeholder="Points to add (use minus to remove, e.g. -2.5)" className={input} />
        <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Reason (required, kept in the audit log)" className={input} />
        <button type="button" onClick={submit} disabled={pending || !studentId || !points || !reason.trim()} className="smc-btn-gold px-5 py-2.5">
          Save correction
        </button>
        {msg && <p className={`font-semibold ${msg.ok ? "text-[#1d7a35]" : "text-[#a1281b]"}`}>{msg.text}</p>}
      </div>
    </Section>
  );
}
