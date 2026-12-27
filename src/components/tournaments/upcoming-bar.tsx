"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Swords, X } from "lucide-react";
import { playTournamentSound } from "@/lib/chess-sound";

type Next = {
  id: string;
  name: string;
  kind: string;
  timeControl: string;
  rounds: number;
  status: "SCHEDULED" | "RUNNING";
  startsAt: string;
  players: number;
  joined: boolean;
  left?: boolean;
  serverNow: number;
};

const HIDE_KEY = "smc-upcoming-tournament-hidden";

function countdown(ms: number) {
  if (ms <= 0) return "starting now";
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d > 0) return `in ${d}d ${h}h`;
  if (h > 0) return `in ${h}h ${m}m`;
  return `in ${m}m ${String(s % 60).padStart(2, "0")}s`;
}

const whenIST = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { weekday: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });

/**
 * The next SMC tournament, floating at the top of the student and coach portals:
 * name, countdown and a Join / Play button. Hidden on tournament pages and in the
 * live classroom and puzzles (no distractions over a board); the ✕ hides it for this visit only (it is back the next time the portal is opened).
 */
export function UpcomingTournamentBar({ base }: { base: "/student" | "/teacher" }) {
  const pathname = usePathname() ?? "";
  const [next, setNext] = useState<Next | null>(null);
  const [hidden, setHidden] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  const offset = useRef(0);
  // Not over a board: tournaments, the live classroom and puzzles stay distraction-free.
  const away = pathname.includes("/tournaments") || pathname.includes("/classroom") || pathname.includes("/puzzles");

  useEffect(() => {
    if (away) return;
    let alive = true;
    const load = async () => {
      try {
        const r = await fetch("/api/tournaments/next", { cache: "no-store" });
        if (!r.ok) return;
        const j = (await r.json()) as { next: Next | null };
        if (!alive) return;
        if (j.next) offset.current = j.next.serverNow - Date.now();
        setNext(j.next);
        setNow(Date.now() + offset.current);
      } catch {
        /* offline: keep what we have */
      }
    };
    const first = setTimeout(() => {
      try {
        setHidden(sessionStorage.getItem(HIDE_KEY));
      } catch {
        /* private mode */
      }
      void load();
    }, 0);
    const poll = setInterval(() => void load(), 60_000);
    const tick = setInterval(() => setNow(Date.now() + offset.current), 1000);
    return () => {
      alive = false;
      clearTimeout(first);
      clearInterval(poll);
      clearInterval(tick);
    };
  }, [away]);

  // Joined, but on another page when it starts: the start sound calls the player over.
  const waiting = !away && !!next && next.joined && next.status === "SCHEDULED";
  const startsAt = next ? Date.parse(next.startsAt) : 0;
  useEffect(() => {
    if (!waiting) return;
    const ms = startsAt - (Date.now() + offset.current);
    if (ms <= 0 || ms > 86_400_000) return;
    const t = setTimeout(() => playTournamentSound("start"), ms);
    return () => clearTimeout(t);
  }, [waiting, startsAt]);

  if (away || !next) return null;
  // Hidden for this visit only; it shows again when it goes live or the portal is opened again.
  const hideId = `${next.id}:${next.status}`;
  if (hidden === hideId) return null;

  const live = next.status === "RUNNING";
  const href = `${base}/tournaments/${next.id}`;

  return (
    <div className="pointer-events-none sticky top-[96px] z-20 -mt-3 mb-4 flex justify-center sm:-mt-4" data-testid="upcoming-tournament">
      <div className="pointer-events-auto flex max-w-full items-center gap-2 rounded-full border border-[#e6cf9f] bg-gradient-to-r from-[#2a1d14] to-[#4a2f1b] py-1.5 pl-2 pr-1.5 text-white shadow-lg shadow-[#2a1d14]/25 sm:gap-3 sm:pl-3">
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${live ? "bg-[#d9483b]" : "bg-[#c8952e]"}`}>
          <Swords className="h-4 w-4" />
        </span>
        <Link href={href} className="min-w-0 leading-tight">
          <span className="block truncate text-[13px] font-bold sm:text-sm">{next.name}</span>
          <span className="block truncate text-[11px] text-[#f1dfbd]">
            {live ? (
              <>
                <span className="mr-1 inline-block h-1.5 w-1.5 animate-pulse rounded-full bg-[#ff6b5e] align-middle" />
                Live now · {next.players} playing
              </>
            ) : (
              <>
                {whenIST(next.startsAt)} · starts {countdown(new Date(next.startsAt).getTime() - now)}
                <span className="hidden sm:inline"> · {next.players} joined</span>
              </>
            )}
          </span>
        </Link>
        <Link
          href={href}
          className="shrink-0 rounded-full bg-[#f3d27a] px-3 py-1.5 text-xs font-bold text-[#2a1d14] hover:bg-[#f7de98] sm:px-4 sm:text-sm"
          data-testid="upcoming-tournament-go"
        >
          {next.joined ? (live ? "Play" : "You're in") : next.left ? "Rejoin" : live ? "Watch" : "Join"}
        </Link>
        <button
          type="button"
          onClick={() => {
            setHidden(hideId);
            try {
              sessionStorage.setItem(HIDE_KEY, hideId);
            } catch {
              /* private mode */
            }
          }}
          className="shrink-0 rounded-full p-1.5 text-[#f1dfbd] hover:bg-white/10"
          aria-label="Hide"
          title="Hide for now"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
