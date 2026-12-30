"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useUsernameGate } from "@/components/tournaments/username";
import { BannedPlayers, RatingList } from "@/components/tournaments/rating-list";
import { CalendarClock, Plus, Settings2, Swords, Trophy, Users, Zap, Timer } from "lucide-react";
import {
  cancelTournamentAction,
  createTournamentAction,
  getTournamentSettingsAction,
  joinTournamentAction,
  listTournamentsAction,
  saveTournamentSettingsAction,
  startTournamentNowAction,
  updateTournamentAction,
  withdrawTournamentAction,
} from "@/actions/tournament-actions";

type Lists = Extract<Awaited<ReturnType<typeof listTournamentsAction>>, { ok: true }>["data"];
type T = Lists["upcoming"][number];
type Settings = Extract<Awaited<ReturnType<typeof getTournamentSettingsAction>>, { ok: true }>["data"];
type Slot = Settings["slots"][number];

const DAYS = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function fmtIST(iso: string) {
  return new Date(iso).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

export function fmtCountdown(ms: number) {
  if (ms <= 0) return "starting…";
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `in ${d}d ${h}h`;
  if (h > 0) return `in ${h}h ${m}m`;
  return `in ${m}:${String(s % 60).padStart(2, "0")}`;
}

function KindBadge({ kind }: { kind: string }) {
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${kind === "BLITZ" ? "bg-[#fde2c8] text-[#8a3b0f]" : "bg-[#e6eedb] text-[#3d5a1e]"}`}>
      {kind === "BLITZ" ? <Zap className="h-3 w-3" /> : <Timer className="h-3 w-3" />}
      {kind === "BLITZ" ? "Blitz" : "Rapid"}
    </span>
  );
}

/** "2026-12-22T21:00" in India time for a datetime-local input. */
function toLocalInput(iso: string) {
  const d = new Date(new Date(iso).getTime() + 330 * 60_000);
  return d.toISOString().slice(0, 16);
}
/** datetime-local value, read as India time, to an ISO instant. */
function fromLocalInput(v: string) {
  return new Date(new Date(v + ":00Z").getTime() - 330 * 60_000).toISOString();
}

export function TournamentLobby({ base, isAdmin, initial }: { base: string; isAdmin: boolean; initial: Lists | null }) {
  const [lists, setLists] = useState<Lists | null>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [now, setNow] = useState(() => Date.now());
  const [form, setForm] = useState<null | { id?: string; name: string; kind: "RAPID" | "BLITZ"; timeControl: string; rounds: number; startsAt: string }>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const gate = useUsernameGate();

  const refresh = useCallback(async () => {
    const r = await listTournamentsAction();
    if (r.ok) setLists(r.data);
  }, []);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    const p = setInterval(() => void refresh(), 15_000);
    return () => {
      clearInterval(t);
      clearInterval(p);
    };
  }, [refresh]);

  const run = (fn: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) =>
    start(async () => {
      const r = await fn();
      if (!r.ok) setError(r.error ?? "Something went wrong.");
      else {
        setError(null);
        after?.();
      }
      await refresh();
    });

  // Joining asks for the tournament username the first time.
  const joinT = (id: string): void => run(async () => gate.check(await joinTournamentAction(id), () => joinT(id)));

  const card = (t: T, section: "running" | "upcoming" | "finished") => (
    <div key={t.id} className="smc-card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between" data-testid="tournament-card">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-2">
          <KindBadge kind={t.kind} />
          {section === "running" && <span className="rounded-full bg-[#b3261e] px-2 py-0.5 text-[10px] font-bold uppercase text-white">Live · Round {t.currentRound}/{t.rounds}</span>}
          {t.status === "CANCELLED" && <span className="rounded-full bg-[#efe5d7] px-2 py-0.5 text-[10px] font-bold uppercase text-[#7a6e62]">Cancelled</span>}
          {t.joined && section !== "finished" && <span className="rounded-full bg-[#fbe8c4] px-2 py-0.5 text-[10px] font-bold uppercase text-[#7a4a12]">Joined</span>}
        </div>
        <Link href={`${base}/tournaments/${t.id}`} className="smc-serif mt-1 block truncate text-lg font-bold text-[#1a1714] hover:underline">
          {t.name}
        </Link>
        <p className="text-sm text-[#7a6e62]">
          {t.timeControl} · {t.rounds} rounds · {fmtIST(t.startsAt)} IST · <Users className="inline h-3.5 w-3.5" /> {t.players}
          {section === "upcoming" && <span suppressHydrationWarning className="ml-1 font-semibold text-[#3a2210]">({fmtCountdown(new Date(t.startsAt).getTime() - now)})</span>}
        </p>
        {t.note && <p className="mt-1 text-xs text-[#7a6e62]">{t.note}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        {section !== "finished" &&
          (t.joined ? (
            <button type="button" disabled={pending} onClick={() => {
                if (section === "upcoming" || window.confirm("Leave the tournament? If you are playing a game now, you lose it.\n\nYou can come back with Rejoin until the last round starts.")) run(() => withdrawTournamentAction(t.id));
              }} className="smc-control rounded-full px-4 py-2 text-sm font-semibold">
              Leave
            </button>
          ) : (
            <button
              type="button"
              disabled={pending}
              onClick={() => joinT(t.id)}
              className="rounded-full bg-[#3a2210] px-5 py-2 text-sm font-semibold text-white hover:bg-[#5a3a24] disabled:opacity-60"
            >
              {t.left && section === "running" ? "Rejoin" : "Join"}
            </button>
          ))}
        <Link href={`${base}/tournaments/${t.id}`} className="smc-control rounded-full px-4 py-2 text-sm font-semibold">
          {section === "finished" ? "Results" : "Open"}
        </Link>
        {isAdmin && section === "upcoming" && (
          <>
            <button
              type="button"
              onClick={() => setForm({ id: t.id, name: t.name, kind: t.kind as "RAPID" | "BLITZ", timeControl: t.timeControl, rounds: t.rounds, startsAt: toLocalInput(t.startsAt) })}
              className="smc-control rounded-full px-3 py-2 text-xs font-semibold"
            >
              Edit
            </button>
            <button
              type="button"
              onClick={() => {
                if (window.confirm("Start this tournament now?")) run(() => startTournamentNowAction(t.id));
              }}
              className="smc-control rounded-full px-3 py-2 text-xs font-semibold"
            >
              Start now
            </button>
          </>
        )}
        {isAdmin && section !== "finished" && (
          <button
            type="button"
            onClick={() => {
              const why = window.prompt("Cancel this tournament? Reason shown to players:", "Cancelled by the academy.");
              if (why !== null) run(() => cancelTournamentAction(t.id, why));
            }}
            className="smc-control rounded-full px-3 py-2 text-xs font-semibold text-[#b3261e]"
          >
            Cancel
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {gate.dialog}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="smc-serif flex items-center gap-2 text-3xl font-bold text-[#1a1714]">
            <Swords className="h-7 w-7 text-[#a0692a]" /> Tournaments
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[#7a6e62]">
            Swiss tournaments played here on the SMC board, open to everyone. Every Tuesday (Rapid 8+0) and Wednesday (Blitz 3+1) at 9:00 PM. Students in a batch earn leaderboard points in
            proportion to their score: up to 1.5 for a Rapid and 1 for a Blitz (of 100). The winner and the Best SMC player also get a Chocolate Point.
          </p>
        </div>
        {isAdmin && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setForm({ name: "", kind: "RAPID", timeControl: "8+0", rounds: 5, startsAt: toLocalInput(new Date(Date.now() + 3600_000).toISOString()) })}
              className="flex items-center gap-1.5 rounded-full bg-[#3a2210] px-4 py-2 text-sm font-semibold text-white"
            >
              <Plus className="h-4 w-4" /> New tournament
            </button>
            <button
              type="button"
              onClick={async () => {
                const r = await getTournamentSettingsAction();
                if (r.ok) setSettings(r.data);
              }}
              className="smc-control flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-semibold"
            >
              <Settings2 className="h-4 w-4" /> Schedule & points
            </button>
          </div>
        )}
      </div>

      {error && <p className="rounded-lg bg-[#fde8e6] px-4 py-2 text-sm text-[#b3261e]">{error}</p>}

      {isAdmin && form && (
        <div className="smc-card space-y-3 p-5" data-testid="tournament-form">
          <h2 className="smc-serif text-xl font-bold">{form.id ? "Edit tournament" : "New tournament"}</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <label className="text-sm lg:col-span-2">
              Name
              <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Leave empty for an automatic name" className="smc-control mt-1 h-10 w-full rounded-lg px-3" />
            </label>
            <label className="text-sm">
              Type
              <select
                value={form.kind}
                onChange={(e) => {
                  const kind = e.target.value as "RAPID" | "BLITZ";
                  setForm({ ...form, kind, timeControl: kind === "BLITZ" ? "3+1" : "8+0", rounds: kind === "BLITZ" ? 7 : 5 });
                }}
                className="smc-control mt-1 h-10 w-full rounded-lg px-3"
              >
                <option value="RAPID">Rapid (up to 15 pts)</option>
                <option value="BLITZ">Blitz (up to 10 pts)</option>
              </select>
            </label>
            <label className="text-sm">
              Time control
              <input value={form.timeControl} onChange={(e) => setForm({ ...form, timeControl: e.target.value })} className="smc-control mt-1 h-10 w-full rounded-lg px-3" />
            </label>
            <label className="text-sm">
              Rounds
              <input type="number" min={1} max={15} value={form.rounds} onChange={(e) => setForm({ ...form, rounds: Number(e.target.value) })} className="smc-control mt-1 h-10 w-full rounded-lg px-3" />
            </label>
            <label className="text-sm lg:col-span-2">
              Starts (India time)
              <input type="datetime-local" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} className="smc-control mt-1 h-10 w-full rounded-lg px-3" />
            </label>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                const f = { name: form.name, kind: form.kind, timeControl: form.timeControl, rounds: form.rounds, startsAt: fromLocalInput(form.startsAt) };
                run(() => (form.id ? updateTournamentAction(form.id, f) : createTournamentAction(f)), () => setForm(null));
              }}
              className="rounded-full bg-[#3a2210] px-5 py-2 text-sm font-semibold text-white"
            >
              Save
            </button>
            <button type="button" onClick={() => setForm(null)} className="smc-control rounded-full px-4 py-2 text-sm font-semibold">
              Close
            </button>
          </div>
        </div>
      )}

      {isAdmin && settings && <SettingsPanel settings={settings} onClose={() => setSettings(null)} onSaved={() => void refresh()} />}

      {!lists ? (
        <p className="text-sm text-[#7a6e62]">Loading…</p>
      ) : (
        <>
          {lists.running.length > 0 && (
            <section className="space-y-3">
              <h2 className="smc-serif text-xl font-bold">Live now</h2>
              {lists.running.map((t) => card(t, "running"))}
            </section>
          )}
          <section className="space-y-3">
            <h2 className="smc-serif flex items-center gap-2 text-xl font-bold">
              <CalendarClock className="h-5 w-5 text-[#a0692a]" /> Upcoming
            </h2>
            {lists.upcoming.length === 0 ? <p className="text-sm text-[#7a6e62]">No tournaments scheduled yet.</p> : lists.upcoming.map((t) => card(t, "upcoming"))}
          </section>
          <section className="space-y-3">
            <h2 className="smc-serif flex items-center gap-2 text-xl font-bold">
              <Trophy className="h-5 w-5 text-[#a0692a]" /> Recent results
            </h2>
            {lists.finished.length === 0 ? <p className="text-sm text-[#7a6e62]">No finished tournaments yet.</p> : lists.finished.map((t) => card(t, "finished"))}
          </section>
          <RatingList />
          {isAdmin && <BannedPlayers />}
        </>
      )}
    </div>
  );
}

function SettingsPanel({ settings, onClose, onSaved }: { settings: Settings; onClose: () => void; onSaved: () => void }) {
  const [s, setS] = useState(settings);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const setSlot = (i: number, patch: Partial<Slot>) => setS({ ...s, slots: s.slots.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
  return (
    <div className="smc-card space-y-4 p-5" data-testid="tournament-settings">
      <div className="flex items-center justify-between">
        <h2 className="smc-serif text-xl font-bold">Weekly schedule & points</h2>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={s.enabled} onChange={(e) => setS({ ...s, enabled: e.target.checked })} /> Automatic tournaments on
        </label>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="text-left text-xs uppercase text-[#7a6e62]">
            <tr>
              <th className="pb-2">On</th>
              <th className="pb-2">Type</th>
              <th className="pb-2">Day</th>
              <th className="pb-2">Time (IST)</th>
              <th className="pb-2">Time control</th>
              <th className="pb-2">Rounds</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {s.slots.map((slot, i) => (
              <tr key={slot.key} className="border-t border-[#efe5d7]">
                <td className="py-2">
                  <input type="checkbox" checked={slot.enabled} onChange={(e) => setSlot(i, { enabled: e.target.checked })} aria-label="Enabled" />
                </td>
                <td>
                  <select value={slot.kind} onChange={(e) => setSlot(i, { kind: e.target.value as Slot["kind"] })} className="smc-control h-9 rounded-lg px-2">
                    <option value="RAPID">Rapid</option>
                    <option value="BLITZ">Blitz</option>
                  </select>
                </td>
                <td>
                  <select value={slot.weekday} onChange={(e) => setSlot(i, { weekday: Number(e.target.value) })} className="smc-control h-9 rounded-lg px-2">
                    {DAYS.slice(1).map((d, k) => (
                      <option key={d} value={k + 1}>
                        {d}
                      </option>
                    ))}
                  </select>
                </td>
                <td>
                  <input type="time" value={slot.time} onChange={(e) => setSlot(i, { time: e.target.value })} className="smc-control h-9 rounded-lg px-2" />
                </td>
                <td>
                  <input value={slot.timeControl} onChange={(e) => setSlot(i, { timeControl: e.target.value })} className="smc-control h-9 w-20 rounded-lg px-2" />
                </td>
                <td>
                  <input type="number" min={1} max={15} value={slot.rounds} onChange={(e) => setSlot(i, { rounds: Number(e.target.value) })} className="smc-control h-9 w-16 rounded-lg px-2" />
                </td>
                <td>
                  <button type="button" onClick={() => setS({ ...s, slots: s.slots.filter((_, j) => j !== i) })} className="text-xs font-semibold text-[#b3261e]">
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button
        type="button"
        onClick={() => setS({ ...s, slots: [...s.slots, { key: `slot-${Date.now().toString(36)}`, kind: "RAPID", weekday: 6, time: "18:00", timeControl: "8+0", rounds: 5, enabled: true }] })}
        className="smc-control rounded-full px-3 py-1.5 text-xs font-semibold"
      >
        + Add a weekly tournament
      </button>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-sm">
          Rapid: points for a perfect score (15 = 1.5 on the 100-point leaderboard)
          <input type="number" min={0} max={100} value={s.rapidPoints} onChange={(e) => setS({ ...s, rapidPoints: Number(e.target.value) })} className="smc-control mt-1 h-10 w-full rounded-lg px-3" />
        </label>
        <label className="text-sm">
          Blitz: points for a perfect score (10 = 1 on the 100-point leaderboard)
          <input type="number" min={0} max={100} value={s.blitzPoints} onChange={(e) => setS({ ...s, blitzPoints: Number(e.target.value) })} className="smc-control mt-1 h-10 w-full rounded-lg px-3" />
        </label>
        <label className="text-sm">
          Create tournaments this many days ahead
          <input type="number" min={1} max={28} value={s.daysAhead} onChange={(e) => setS({ ...s, daysAhead: Number(e.target.value) })} className="smc-control mt-1 h-10 w-full rounded-lg px-3" />
        </label>
      </div>
      <p className="text-xs text-[#7a6e62]">Points are proportional: e.g. 4 out of 5 in a Rapid = 4/5 × 15 = 12. A student&apos;s monthly tournament total is capped at 100.</p>
      {msg && <p className="text-sm text-[#7a4a12]">{msg}</p>}
      <div className="flex gap-2">
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await saveTournamentSettingsAction(s);
              setMsg(r.ok ? "Saved. Upcoming tournaments were updated." : r.error);
              if (r.ok) onSaved();
            })
          }
          className="rounded-full bg-[#3a2210] px-5 py-2 text-sm font-semibold text-white"
        >
          Save schedule
        </button>
        <button type="button" onClick={onClose} className="smc-control rounded-full px-4 py-2 text-sm font-semibold">
          Close
        </button>
      </div>
    </div>
  );
}
