"use client";

import { useState, useTransition } from "react";
import { Award, RotateCcw, Star, Trophy } from "lucide-react";
import { awardStarsAction, resetBatchScoresAction } from "@/actions/classroom-actions";
import { Btn, Card, Notice, inputCls, type Refresh, type State } from "./ui";

export function LeaderboardPanel({ state, refresh }: { state: State; refresh: Refresh }) {
  const [scope, setScope] = useState<"session" | "batch">("session");
  const rows = scope === "session" ? state.leaderboard.session : state.leaderboard.batch;
  const me = state.viewer.studentProfileId;
  const manage = state.viewer.canManage;

  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_380px] xl:gap-6">
      <div className="space-y-4">
        {state.awards.length > 0 && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {state.awards.map((a) => (
              <div key={a.title} className="rounded-2xl border border-[#f0d9a8] bg-gradient-to-b from-[#fff7e6] to-[#fbe8c4] p-3 text-center">
                <Award className="mx-auto h-6 w-6 text-[#c8892a]" />
                <p className="mt-1 text-[11px] font-bold uppercase tracking-wide text-[#7a581f]">{a.title}</p>
                <p className="mt-0.5 truncate text-[14px] font-bold text-[#1a1714]">{a.name}</p>
                <p className="text-[12px] text-[#4a4038]">{a.detail}</p>
              </div>
            ))}
          </div>
        )}

        <Card
          title="Class leaderboard"
          icon={<Trophy className="h-5 w-5 text-[#c8892a]" />}
          right={
            <div className="inline-flex rounded-full border border-[#e3d8c9] p-0.5">
              {(["session", "batch"] as const).map((s) => (
                <button key={s} type="button" onClick={() => setScope(s)} className={`rounded-full px-3 py-1.5 text-[13px] font-semibold ${scope === s ? "bg-[#3a2210] text-white" : "text-[#4a4038]"}`}>
                  {s === "session" ? "This class" : "Whole batch"}
                </button>
              ))}
            </div>
          }
        >
          <div className="-mx-1 overflow-x-auto px-1">
            <table className="w-full min-w-[520px] text-[14px]">
              <thead>
                <tr className="text-left text-[12px] text-[#7a6e62]">
                  <th className="py-1 pr-2">#</th>
                  <th className="py-1">Student</th>
                  <th className="py-1 text-right">Practice</th>
                  <th className="py-1 text-right">Tournament</th>
                  <th className="py-1 text-right">Puzzles</th>
                  <th className="py-1 text-right">Total</th>
                  <th className="py-1 pl-3 text-right">Stars</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.studentProfileId} className={`border-t border-[#efe5d7] ${r.studentProfileId === me ? "bg-[#fbe8c4]/50" : ""}`}>
                    <td className="py-2 pr-2 font-bold text-[#7a6e62]">{r.rank}</td>
                    <td className="py-2 font-semibold text-[#1a1714]">{r.name}{r.studentProfileId === me ? " (you)" : ""}</td>
                    <td className="py-2 text-right text-[#4a4038]">{r.live}</td>
                    <td className="py-2 text-right text-[#4a4038]">{r.tournament}</td>
                    <td className="py-2 text-right text-[#4a4038]">{r.puzzles}</td>
                    <td className="py-2 text-right font-bold text-[#1a1714]">{r.total}</td>
                    <td className="py-2 pl-3 text-right font-bold text-[#c8892a]">{r.stars > 0 ? `${r.stars} ★` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[11px] text-[#7a6e62]">
            {`Practice puzzles as scored by the coach (2nd try half, 3rd+ a quarter, hint costs points) · Tournament ${state.points.tournamentPerPoint} per game point · Puzzle Run ${state.points.racerPerSolve} per puzzle · Royale ${state.points.royalePerPoint} per round point. Stars are shown separately and don’t add to points.`}
            {scope === "batch" && state.leaderboard.resetAt && ` Counting since ${new Date(state.leaderboard.resetAt).toLocaleDateString("en-IN")}.`}
          </p>
        </Card>
      </div>

      <div className="space-y-4">
        {manage && <AwardStars state={state} refresh={refresh} />}
        <Card title="Stars this class" icon={<Star className="h-5 w-5 text-[#c8892a]" fill="currentColor" />}>
          {state.stars.length === 0 ? (
            <p className="text-[14px] text-[#7a6e62]">No stars yet{manage ? " — award some for great effort!" : "."}</p>
          ) : (
            <ul className="space-y-2">
              {state.stars.map((s, i) => (
                <li key={i} className="rounded-xl bg-[#f8f1e6] px-3 py-2">
                  <p className="text-[14px] font-semibold text-[#1a1714]">
                    {s.name} <span className="text-[#c8892a]">{"★".repeat(s.count)}</span>
                  </p>
                  <p className="text-[13px] text-[#4a4038]">{s.reason}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
        {manage && <ResetScores state={state} refresh={refresh} />}
      </div>
    </div>
  );
}

function AwardStars({ state, refresh }: { state: State; refresh: Refresh }) {
  const students = state.students ?? [];
  const [who, setWho] = useState("");
  const [count, setCount] = useState(1);
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<{ tone: "good" | "bad"; text: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <Card title="Award stars" icon={<Star className="h-5 w-5 text-[#c8892a]" />}>
      <div className="space-y-2">
        <select value={who} onChange={(e) => setWho(e.target.value)} className={inputCls} aria-label="Student">
          <option value="">Choose a student…</option>
          {students.map((s) => <option key={s.studentProfileId} value={s.studentProfileId}>{s.name}{s.present ? "" : " (not connected)"}</option>)}
        </select>
        <div className="flex gap-1.5" role="radiogroup" aria-label="Number of stars">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" role="radio" aria-checked={count === n} onClick={() => setCount(n)} className={`h-10 flex-1 rounded-xl border text-[15px] font-bold ${count === n ? "border-[#e0a43a] bg-[#fbe8c4] text-[#7a581f]" : "border-[#efe5d7] bg-white text-[#4a4038]"}`}>
              {n}★
            </button>
          ))}
        </div>
        <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="Reason, e.g. great calculation in the endgame" className={inputCls} aria-label="Reason" />
        <Btn
          tone="gold"
          className="w-full"
          disabled={pending || !who || reason.trim().length < 3 || state.session.status !== "OPEN"}
          onClick={() =>
            start(async () => {
              const res = await awardStarsAction(state.session.id, { studentProfileId: who, count, reason });
              setMsg(res.ok ? { tone: "good", text: "Stars awarded — the student sees them now." } : { tone: "bad", text: res.error });
              if (res.ok) setReason("");
              refresh();
            })
          }
        >
          Award {count} star{count > 1 ? "s" : ""}
        </Btn>
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
      </div>
    </Card>
  );
}

function ResetScores({ state, refresh }: { state: State; refresh: Refresh }) {
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <Card title="Reset batch scores">
      <p className="text-[13px] text-[#4a4038]">Starts the “Whole batch” leaderboard from zero. Nothing is deleted — past results and stars stay in the history.</p>
      {confirm ? (
        <div className="mt-3 flex gap-2">
          <Btn
            tone="danger"
            disabled={pending}
            onClick={() =>
              start(async () => {
                const res = await resetBatchScoresAction(state.session.id);
                setMsg(res.ok ? "Batch scores reset." : res.error);
                setConfirm(false);
                refresh();
              })
            }
          >
            Yes, reset
          </Btn>
          <Btn tone="ghost" onClick={() => setConfirm(false)}>Cancel</Btn>
        </div>
      ) : (
        <Btn className="mt-3" onClick={() => setConfirm(true)}>
          <RotateCcw className="h-4 w-4" /> Reset activity scores
        </Btn>
      )}
      {msg && <p className="mt-2 text-[12px] text-[#4a4038]">{msg}</p>}
    </Card>
  );
}
