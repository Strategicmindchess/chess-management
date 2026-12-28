"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { BarChart3, ShieldBan } from "lucide-react";
import { listBannedAction, ratingListAction, unbanUserAction } from "@/actions/tournament-actions";

type Ratings = Extract<Awaited<ReturnType<typeof ratingListAction>>, { ok: true }>["data"];
type Banned = Extract<Awaited<ReturnType<typeof listBannedAction>>, { ok: true }>["data"];

const KINDS = [
  { key: "rapid", label: "Rapid" },
  { key: "blitz", label: "Blitz" },
] as const;

/** The SMC tournament ratings, best first: one list for Rapid and one for Blitz. */
export function RatingList() {
  const [data, setData] = useState<Ratings | null>(null);
  const [picked, setPicked] = useState<"rapid" | "blitz" | null>(null);
  const [all, setAll] = useState(false);
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const r = await ratingListAction();
      if (alive && r.ok) setData(r.data);
    };
    const first = setTimeout(() => void load(), 0);
    const t = setInterval(() => void load(), 60_000);
    return () => {
      alive = false;
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);
  // Opened from an "SMC Ratings" link: go to the list once it is there.
  const section = useRef<HTMLElement>(null);
  const loaded = !!data;
  useEffect(() => {
    if (loaded && window.location.hash === "#ratings") section.current?.scrollIntoView();
  }, [loaded]);
  if (!data || data.rapid.total + data.blitz.total === 0) return null;
  const kind = picked ?? (data.rapid.total ? "rapid" : "blitz");
  const list = data[kind];
  const label = kind === "blitz" ? "Blitz" : "Rapid";
  const shown = list.top.slice(0, all ? 50 : 10);
  const row = (r: Ratings["rapid"]["top"][number]) => (
    <li key={r.rank} className={`flex items-center gap-3 rounded-lg px-3 py-1.5 text-sm ${r.isMe ? "bg-[#fbe8c4]/70" : ""}`}>
      <span className="w-6 text-right text-xs font-bold text-[#7a6e62]">{r.rank}</span>
      <span className="min-w-0 flex-1 truncate font-semibold text-[#1a1714]">{r.name}</span>
      <span className="text-xs text-[#9a8f84]">
        {r.games} {r.games === 1 ? "game" : "games"}
      </span>
      <span className="w-12 text-right font-black text-[#1a1714]">{r.rating}</span>
    </li>
  );
  return (
    <section ref={section} id="ratings" className="scroll-mt-28 space-y-3" data-testid="rating-list">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="smc-serif flex items-center gap-2 text-xl font-bold">
          <BarChart3 className="h-5 w-5 text-[#a0692a]" /> SMC ratings
        </h2>
        <div role="tablist" aria-label="Rating list" className="flex rounded-full border border-[#e3d8c9] bg-white p-0.5">
          {KINDS.map((k) => (
            <button
              key={k.key}
              type="button"
              role="tab"
              aria-selected={kind === k.key}
              onClick={() => setPicked(k.key)}
              data-testid={`ratings-${k.key}`}
              className={`rounded-full px-4 py-1 text-xs font-bold transition ${kind === k.key ? "bg-[#3a2210] text-white" : "text-[#7a6e62] hover:text-[#1a1714]"}`}
            >
              {k.label}
            </button>
          ))}
        </div>
      </div>
      <div className="smc-card p-3 sm:p-4">
        <p className="mb-2 px-3 text-xs text-[#7a6e62]">Rapid and Blitz have separate ratings, and everyone starts at 1500 in both. Your {label} rating changes after every {label} tournament game played on the board.</p>
        {list.total === 0 && <p className="px-3 text-sm text-[#7a6e62]">Nobody has played a rated {label} game yet.</p>}
        <ul className="sm:columns-2 sm:gap-6">{shown.map(row)}</ul>
        {list.me && !shown.some((r) => r.isMe) && <ul className="mt-2 border-t border-[#efe5d7] pt-2">{row(list.me)}</ul>}
        {list.top.length > 10 && (
          <button type="button" onClick={() => setAll(!all)} className="smc-control mt-3 rounded-full px-4 py-1.5 text-xs font-semibold">
            {all ? "Show fewer" : `Show the top ${list.top.length}`}
          </button>
        )}
      </div>
    </section>
  );
}

/** Admin: players banned for cheating, with a button to lift the ban. */
export function BannedPlayers() {
  const [list, setList] = useState<Banned>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const load = useCallback(async () => {
    const r = await listBannedAction();
    if (r.ok) setList(r.data);
  }, []);
  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);
  if (!list.length) return null;
  return (
    <section className="space-y-3" data-testid="banned-list">
      <h2 className="smc-serif flex items-center gap-2 text-xl font-bold">
        <ShieldBan className="h-5 w-5 text-[#b3261e]" /> Banned players
      </h2>
      <div className="smc-card divide-y divide-[#efe5d7] px-4">
        {list.map((b) => (
          <div key={b.userId} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
            <div className="min-w-0">
              <p className="font-semibold text-[#1a1714]">
                {b.username} {b.name !== b.username && <span className="font-normal text-[#7a6e62]">({b.name})</span>}
              </p>
              <p className="text-xs text-[#7a6e62]">
                {b.reason} · {new Date(b.at).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })}
              </p>
            </div>
            <button
              type="button"
              disabled={pending}
              onClick={() => {
                if (!window.confirm(`Unban ${b.username}? They can join and chat in tournaments again.`)) return;
                start(async () => {
                  const r = await unbanUserAction(b.userId);
                  setError(r.ok ? null : r.error);
                  await load();
                });
              }}
              className="smc-control rounded-full px-4 py-1.5 text-xs font-semibold"
            >
              Unban
            </button>
          </div>
        ))}
        {error && <p className="py-2 text-xs text-[#b3261e]">{error}</p>}
      </div>
    </section>
  );
}
