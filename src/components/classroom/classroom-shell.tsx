"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ChevronDown, ClipboardList, CircleDot, Grid2x2, LogOut, Puzzle, Swords, Upload, Users, Video, WifiOff, Zap } from "lucide-react";
import { getClassroomStateAction } from "@/actions/classroom-actions";
import { formatClassTiming } from "@/lib/timezone";
import { LiveBoardCoach, LiveBoardStudent, type ImportRequest } from "./live-board";
import { TournamentPanel } from "./tournament-panel";
import { PuzzlesPanel } from "./puzzles-panel";
import { ChatCard, ClassLeaderboardCard } from "./class-side";
import { AssignmentReport } from "./assignment-report";
import { type State } from "./ui";

type Tab = "practice" | "run" | "tournament" | "assignments";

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

type LiveClass = { classInstanceId: string; batchName: string; startTime: string; endTime: string };

/** Coach: switch between their classes that are on right now. */
function BatchPicker({ name, current, role }: { name: string; current: string; role: "teacher" | "student" | "admin" }) {
  const [others, setOthers] = useState<LiveClass[]>([]);
  useEffect(() => {
    if (role !== "teacher") return;
    fetch("/api/classroom/current", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { classes: [] }))
      .then((d: { classes: LiveClass[] }) => setOthers((d.classes ?? []).filter((c) => c.classInstanceId !== current)))
      .catch(() => undefined);
  }, [role, current]);
  const chip = "inline-flex h-9 max-w-full items-center gap-2 rounded-full bg-[#fbe8c4] px-3 text-[13px] font-semibold text-[#1a1714] sm:h-10 sm:px-4 sm:text-[14px]";
  if (!others.length) return <span className={chip}><span className="truncate">{name}</span></span>;
  return (
    <details className="relative">
      <summary className={`${chip} cursor-pointer list-none`}>
        <span className="truncate">{name}</span> <ChevronDown className="h-4 w-4 shrink-0" />
      </summary>
      <div className="absolute left-0 z-30 mt-2 min-w-[240px] rounded-2xl border border-[#efe5d7] bg-white p-1.5 shadow-xl">
        <p className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#7a6e62]">Your classes now</p>
        {others.map((c) => (
          <Link key={c.classInstanceId} href={`/teacher/classroom/${c.classInstanceId}`} className="block rounded-xl px-3 py-2 text-[14px] font-semibold text-[#1a1714] hover:bg-[#f8f1e6]">
            {c.batchName} <span className="block text-[12px] font-normal text-[#7a6e62]">{formatClassTiming(c.startTime, c.endTime)}</span>
          </Link>
        ))}
      </div>
    </details>
  );
}

export function ClassroomShell({ initial, backHref }: { initial: State; backHref: string }) {
  const { state, refresh, online } = useClassroom(initial);
  const [tab, setTab] = useState<Tab>("practice");
  const [importReq, setImportReq] = useState<ImportRequest>(null);
  const manage = state.viewer.canManage;
  const s = state.session;
  const ended = s.status === "ENDED";
  const role = state.viewer.role === "TEACHER" ? "teacher" : state.viewer.role === "STUDENT" ? "student" : "admin";

  // Point students at what just started.
  const seen = useRef({ live: state.live?.id, t: `${state.swiss?.id}:${state.swiss?.status}`, p: `${state.puzzles?.id}:${state.puzzles?.currentRound}` });
  useEffect(() => {
    if (manage) return;
    const prev = seen.current;
    const now = { live: state.live?.id, t: `${state.swiss?.id}:${state.swiss?.status}`, p: `${state.puzzles?.id}:${state.puzzles?.currentRound}` };
    if (now.live && now.live !== prev.live && state.live?.status === "LIVE") setTab("practice");
    else if (now.p !== prev.p && state.puzzles?.status === "RUNNING") setTab("run");
    // A class tournament opened for joining, or started.
    else if (now.t !== prev.t && (state.swiss?.status === "SCHEDULED" || state.swiss?.status === "RUNNING")) setTab("tournament");
    seen.current = now;
  }, [state, manage]);

  const tabs: { key: Tab; label: string; icon: typeof Puzzle; badge?: boolean }[] = [
    { key: "practice", label: "Practice (Puzzle)", icon: Puzzle, badge: state.live?.status === "LIVE" },
    { key: "run", label: "Puzzle Run", icon: Zap, badge: state.puzzles?.status === "RUNNING" },
    { key: "tournament", label: "Tournament", icon: Swords, badge: state.swiss?.status === "SCHEDULED" || state.swiss?.status === "RUNNING" },
    { key: "assignments", label: "Assignment Report", icon: ClipboardList },
  ];
  const openImport = (kind: "pgn" | "fen" | "record") => {
    setTab("practice");
    setImportReq((r) => ({ kind, n: (r?.n ?? 0) + 1 }));
  };
  const title = s.lectureName || `${s.batchName} · Live Class`;

  return (
    <div className="mx-auto max-w-[1440px] space-y-3 pb-10 sm:space-y-4">
      {/* Floating helpers would cover the board on phones. */}
      <style>{`@media (max-width: 1023px){[aria-label="Psychology Coach"]{display:none!important}}`}</style>

      {/* Header bar */}
      <div className="smc-card flex flex-col gap-3 !rounded-[22px] px-3 py-3 sm:px-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 sm:gap-3">
          <Link href={backHref} aria-label="Back" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#1a1714] hover:bg-[#f3ece2]">
            <ArrowLeft className="h-5 w-5" />
          </Link>
          <h1 className="min-w-0 max-w-full truncate text-[18px] font-bold text-[#1a1714] sm:text-[22px]" title={title}>{title}</h1>
          <BatchPicker name={s.batchName} current={s.id} role={role} />
        </div>
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {ended ? (
            <span className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] sm:h-10 sm:gap-2 sm:px-4 sm:text-[14px] bg-[#efe7dc] font-bold text-[#7a6e62]">Class ended</span>
          ) : (
            <span className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] sm:h-10 sm:gap-2 sm:px-4 sm:text-[14px] bg-[#1f9d4c] font-bold text-white sm:text-[15px]">
              <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-white" /> Live
            </span>
          )}
          <span className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] sm:h-10 sm:gap-2 sm:px-4 sm:text-[14px] font-semibold ${online ? "bg-[#f3ece2] text-[#1a1714]" : "bg-[#fdecea] text-[#a1281b]"}`}>
            {online ? <><Users className="h-4 w-4 sm:h-5 sm:w-5" /> {state.connected.students}/{state.connected.total}<span className="hidden sm:inline"> Students</span></> : <><WifiOff className="h-4 w-4" /> Reconnecting…</>}
          </span>
          {s.meetLink && !ended && (
            <a href={s.meetLink} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] sm:h-10 sm:gap-2 sm:px-4 sm:text-[14px] bg-[#c8892a] font-semibold text-white hover:bg-[#b07720]">
              <Video className="h-4 w-4" /> Meet
            </a>
          )}
          {/* Leaving only takes you back: the classroom stays open for everyone
              until the class time is over, and you can come back any time. */}
          <Link
            href={backHref}
            title="You can come back any time until the class ends"
            className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[13px] sm:h-10 sm:gap-2 sm:px-4 sm:text-[14px] border-2 border-[#e2554b] bg-white font-semibold text-[#d9342b] transition hover:bg-[#fdecea]"
          >
            Leave<span className="hidden sm:inline"> Class</span> <LogOut className="h-4 w-4" />
          </Link>
        </div>
      </div>

      {ended && (
        <p className="rounded-2xl border border-[#efe5d7] bg-[#f8f1e6] px-4 py-3 text-[14px] text-[#4a4038]">
          This class has ended. Everything below is saved — answers, games, puzzle results and stars.
        </p>
      )}

      {/* Tabs (+ PGN / FEN for the coach) */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="-mx-1 flex max-w-full gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]" role="tablist">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={`relative flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-2xl px-3 text-[14px] font-semibold transition sm:h-11 sm:px-4 sm:text-[15px] ${
                tab === t.key
                  ? "bg-[#fbe8c4] text-[#1a1714] shadow-[inset_0_-3px_0_#e0a43a]"
                  : "border border-[#efe5d7] bg-white text-[#1a1714] hover:bg-[#f8f1e6]"
              }`}
            >
              <t.icon className={`h-5 w-5 ${tab === t.key ? "text-[#e0a43a]" : ""}`} /> {t.label}
              {t.badge && tab !== t.key && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[#16a34a]" />}
            </button>
          ))}
        </div>
        {manage && !ended && (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => openImport("pgn")} className="inline-flex h-10 items-center gap-2 rounded-2xl border border-[#efe5d7] bg-white px-3 text-[14px] font-semibold text-[#1a1714] hover:bg-[#f8f1e6] sm:h-11 sm:px-4 sm:text-[15px]">
              <Upload className="h-5 w-5" /> Upload PGN
            </button>
            <button type="button" onClick={() => openImport("fen")} className="inline-flex h-10 items-center gap-2 rounded-2xl border border-[#efe5d7] bg-white px-3 text-[14px] font-semibold text-[#1a1714] hover:bg-[#f8f1e6] sm:h-11 sm:px-4 sm:text-[15px]">
              <Grid2x2 className="h-5 w-5" /> FEN
            </button>
            <button type="button" onClick={() => openImport("record")} className="inline-flex h-10 items-center gap-2 rounded-2xl border border-[#efe5d7] bg-white px-3 text-[14px] font-semibold text-[#1a1714] hover:bg-[#f8f1e6] sm:h-11 sm:px-4 sm:text-[15px]">
              <CircleDot className="h-5 w-5 text-[#b3261e]" /> Record Answer
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_360px] xl:items-start">
        <div className="min-w-0">
          <div className={tab === "practice" ? "" : "hidden"}>
            {manage ? <LiveBoardCoach state={state} refresh={refresh} importRequest={importReq} /> : <LiveBoardStudent state={state} refresh={refresh} />}
          </div>
          <div className={tab === "run" ? "" : "hidden"}>
            <PuzzlesPanel state={state} refresh={refresh} />
          </div>
          <div className={tab === "tournament" ? "" : "hidden"}>
            <TournamentPanel state={state} refresh={refresh} />
          </div>
          <div className={tab === "assignments" ? "" : "hidden"}>
            <AssignmentReport state={state} active={tab === "assignments"} />
          </div>
        </div>
        <aside className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-1">
          <ClassLeaderboardCard state={state} refresh={refresh} />
          <ChatCard state={state} refresh={refresh} />
        </aside>
      </div>
    </div>
  );
}
