"use client";

import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowLeft, LogOut, Puzzle, Radio, Swords, Trophy, Users, Video, Wifi, WifiOff } from "lucide-react";
import { endClassAction, getClassroomStateAction } from "@/actions/classroom-actions";
import { formatClassTiming } from "@/lib/timezone";
import { LiveBoardCoach, LiveBoardStudent } from "./live-board";
import { TournamentPanel } from "./tournament-panel";
import { PuzzlesPanel } from "./puzzles-panel";
import { LeaderboardPanel } from "./leaderboard-panel";
import { Btn, Chip, type State } from "./ui";

type Tab = "live" | "tournament" | "puzzles" | "leaderboard";

/**
 * Keeps the classroom state current: a live stream says when anything
 * changes, then this screen fetches its own (role-filtered) state. If the
 * connection drops the browser reconnects and we refetch, so nobody misses a
 * position or a result.
 */
function useClassroom(initial: State) {
  const [state, setState] = useState(initial);
  const [online, setOnline] = useState(true);
  const version = useRef(initial.session.version);
  const inflight = useRef(false);
  const again = useRef(false);
  const sid = initial.session.id;

  const refresh = useCallback(async () => {
    if (inflight.current) {
      again.current = true;
      return;
    }
    inflight.current = true;
    try {
      const res = await getClassroomStateAction(sid);
      if (res.ok) {
        version.current = Math.max(version.current, res.data.session.version);
        setState(res.data);
      }
    } finally {
      inflight.current = false;
      if (again.current) {
        again.current = false;
        void refresh();
      }
    }
  }, [sid]);

  useEffect(() => {
    let es: EventSource | null = null;
    let closed = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const connect = () => {
      es = new EventSource(`/api/classroom/${sid}/stream`);
      es.onopen = () => {
        setOnline(true);
        void refresh();
      };
      es.onmessage = (e) => {
        try {
          const { v } = JSON.parse(e.data) as { v: number };
          // A short random wait spreads 30 screens refreshing at the same moment.
          if (v > version.current) setTimeout(() => void refresh(), Math.random() * 400);
        } catch {
          /* ignore */
        }
      };
      es.onerror = () => {
        setOnline(false);
        if (es?.readyState === EventSource.CLOSED && !closed) {
          retry = setTimeout(connect, 3000);
        }
      };
    };
    connect();
    // Safety net: refetch now and then even if the stream is quiet.
    const poll = setInterval(() => !document.hidden && void refresh(), 20_000);
    const onVisible = () => !document.hidden && void refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      closed = true;
      es?.close();
      clearTimeout(retry);
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [sid, refresh]);

  return { state, refresh, online };
}

export function ClassroomShell({ initial, backHref }: { initial: State; backHref: string }) {
  const { state, refresh, online } = useClassroom(initial);
  const [tab, setTab] = useState<Tab>("live");
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [pending, start] = useTransition();
  const manage = state.viewer.canManage;
  const s = state.session;
  const ended = s.status === "ENDED";

  // Point students at what just started.
  const seen = useRef({ live: state.live?.id, t: state.tournament?.currentRound, p: `${state.puzzles?.id}:${state.puzzles?.currentRound}` });
  useEffect(() => {
    if (manage) return;
    const prev = seen.current;
    const now = { live: state.live?.id, t: state.tournament?.currentRound, p: `${state.puzzles?.id}:${state.puzzles?.currentRound}` };
    if (now.live && now.live !== prev.live && state.live?.status === "LIVE") setTab("live");
    else if (now.p !== prev.p && state.puzzles?.status === "RUNNING") setTab("puzzles");
    else if (now.t !== prev.t && state.tournament?.status === "RUNNING") setTab("tournament");
    seen.current = now;
  }, [state, manage]);

  const tabs: { key: Tab; label: string; icon: typeof Radio; badge?: boolean }[] = [
    { key: "live", label: "Live Board", icon: Radio, badge: state.live?.status === "LIVE" },
    { key: "tournament", label: "Tournament", icon: Swords, badge: state.tournament?.status === "RUNNING" },
    { key: "puzzles", label: "Puzzles", icon: Puzzle, badge: state.puzzles?.status === "RUNNING" },
    { key: "leaderboard", label: "Leaderboard", icon: Trophy },
  ];

  return (
    <div className="mx-auto max-w-[1280px] space-y-4 pb-10 sm:space-y-5">
      {/* Floating helpers would cover the board on phones. */}
      <style>{`@media (max-width: 1023px){[aria-label="Psychology Coach"]{display:none!important}}`}</style>

      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <Link href={backHref} className="mb-1 inline-flex items-center gap-1 text-[13px] font-semibold text-[#7a6e62] hover:text-[#1a1714]">
            <ArrowLeft className="h-4 w-4" /> Back
          </Link>
          <h1 className="smc-page-title smc-serif flex flex-wrap items-center gap-3 text-[28px] font-bold leading-tight sm:text-[36px]">
            Live Classroom
            {ended ? <Chip>Class ended</Chip> : <Chip tone="live">LIVE</Chip>}
          </h1>
          <p className="smc-page-subtitle mt-1 truncate text-[15px]">
            {s.batchName}{s.lectureName ? ` · ${s.lectureName}` : ""} · {formatClassTiming(s.startTime, s.endTime)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-[13px] font-semibold ${online ? "bg-[#f3ece2] text-[#4a4038]" : "bg-[#fdecea] text-[#a1281b]"}`}>
            {online ? <Wifi className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}
            {online ? <><Users className="h-4 w-4" /> {state.connected.students}/{state.connected.total} students</> : "Reconnecting…"}
          </span>
          {s.meetLink && !ended && (
            <a href={s.meetLink} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-10 items-center gap-2 rounded-full bg-[#c8892a] px-4 text-[14px] font-semibold text-white shadow-[0_6px_14px_-4px_rgba(168,116,18,0.55)] hover:bg-[#b07720]">
              <Video className="h-4 w-4" /> Google Meet
            </a>
          )}
          {manage && !ended && (
            confirmEnd ? (
              <span className="flex items-center gap-1">
                <Btn tone="danger" disabled={pending} onClick={() => start(async () => { await endClassAction(s.id); setConfirmEnd(false); refresh(); })}>End for everyone</Btn>
                <Btn tone="ghost" onClick={() => setConfirmEnd(false)}>Cancel</Btn>
              </span>
            ) : (
              <Btn onClick={() => setConfirmEnd(true)}><LogOut className="h-4 w-4" /> End class</Btn>
            )
          )}
        </div>
      </div>

      {ended && (
        <p className="rounded-2xl border border-[#efe5d7] bg-[#f8f1e6] px-4 py-3 text-[14px] text-[#4a4038]">
          This class has ended. Everything below is saved — answers, games, puzzle results and stars.
        </p>
      )}

      <div className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1" role="tablist">
        <div className="smc-control inline-flex shrink-0 rounded-full p-1">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={`relative flex items-center gap-2 whitespace-nowrap rounded-full px-3 py-2 text-sm font-semibold transition sm:px-4 ${tab === t.key ? "smc-btn-gold" : "text-[#4a4038] hover:text-[#1a1714]"}`}
            >
              <t.icon className="h-4 w-4" /> {t.label}
              {t.badge && tab !== t.key && <span className="absolute right-1 top-1 h-2 w-2 rounded-full bg-[#16a34a]" />}
            </button>
          ))}
        </div>
      </div>

      <div className={tab === "live" ? "" : "hidden"}>
        {manage ? <LiveBoardCoach state={state} refresh={refresh} /> : <LiveBoardStudent state={state} refresh={refresh} />}
      </div>
      <div className={tab === "tournament" ? "" : "hidden"}>
        <TournamentPanel state={state} refresh={refresh} />
      </div>
      <div className={tab === "puzzles" ? "" : "hidden"}>
        <PuzzlesPanel state={state} refresh={refresh} />
      </div>
      <div className={tab === "leaderboard" ? "" : "hidden"}>
        <LeaderboardPanel state={state} refresh={refresh} />
      </div>
    </div>
  );
}
