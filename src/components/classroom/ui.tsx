"use client";

import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Chess, SQUARES } from "chess.js";
import type { Key } from "chessground/types";
import type { ClassroomState } from "@/lib/classroom/service";
import { PuzzleBoard } from "@/components/puzzles/puzzle-board";
import { BoardThemePicker } from "@/components/chess/board-theme";

export type State = ClassroomState;
export type Refresh = () => void;

export const uciParts = (uci: string) => ({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });

/** Legal destinations for chessground from a chess.js position. */
export function destsOf(c: Chess): Map<Key, Key[]> {
  const dests = new Map<Key, Key[]>();
  for (const s of SQUARES) {
    const ms = c.moves({ square: s, verbose: true });
    if (ms.length) dests.set(s as Key, ms.map((m) => m.to as Key));
  }
  return dests;
}

export const turnColor = (c: Chess) => (c.turn() === "w" ? "white" : "black") as "white" | "black";

/** Plays from→to, promoting to a queen when needed; returns the UCI or null if illegal. */
export function tryMove(c: Chess, from: string, to: string): string | null {
  try {
    const piece = c.get(from as Parameters<Chess["get"]>[0]);
    const promo = piece?.type === "p" && (to[1] === "8" || to[1] === "1") ? "q" : undefined;
    const m = c.move({ from, to, promotion: promo });
    return m.from + m.to + (m.promotion ?? "");
  } catch {
    return null;
  }
}

export function Card({ title, icon, right, children, className = "" }: { title?: ReactNode; icon?: ReactNode; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`smc-card !rounded-[22px] p-4 sm:p-5 ${className}`}>
      {(title || right) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && (
            <h2 className="flex items-center gap-2 text-[17px] font-bold text-[#1a1714] sm:text-[19px]">
              {icon}
              {title}
            </h2>
          )}
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

type BtnTone = "gold" | "dark" | "outline" | "ghost" | "danger";
export function Btn({ tone = "outline", className = "", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: BtnTone }) {
  const tones: Record<BtnTone, string> = {
    gold: "smc-btn-gold",
    dark: "bg-[#3a2210] text-white hover:bg-[#4a2c15]",
    outline: "border border-[#dccfbd] bg-white text-[#1a1714] hover:bg-[#f8f1e6]",
    ghost: "text-[#4a4038] hover:bg-[#f3ece2]",
    danger: "border border-[#f2c4bd] bg-white text-[#a1281b] hover:bg-[#fdecea]",
  };
  return (
    <button
      type="button"
      {...rest}
      className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-full px-4 text-[14px] font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${tones[tone]} ${className}`}
    />
  );
}

export function Chip({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "gold" | "green" | "red" | "live" | "blue" }) {
  const tones = {
    neutral: "bg-[#f3ece2] text-[#4a4038]",
    gold: "bg-[#fbe8c4] text-[#7a581f]",
    green: "bg-[#e8f6ea] text-[#17692f]",
    red: "bg-[#fdecea] text-[#a1281b]",
    blue: "bg-[#e8eef6] text-[#2d4f73]",
    live: "bg-[#e3f4e1] text-[#1f7a32]",
  };
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-[12px] font-bold ${tones[tone]}`}>
      {tone === "live" && <span className="h-2 w-2 animate-pulse rounded-full bg-[#16a34a]" />}
      {children}
    </span>
  );
}

export function Notice({ tone, children }: { tone: "good" | "bad" | "info"; children: ReactNode }) {
  const tones = {
    good: "border-[#bfe3c6] bg-[#e8f6ea] text-[#17692f]",
    bad: "border-[#f2c4bd] bg-[#fdecea] text-[#a1281b]",
    info: "border-[#efe5d7] bg-[#f8f1e6] text-[#4a4038]",
  };
  return (
    <div role="status" aria-live="polite" className={`rounded-2xl border px-4 py-3 text-[14px] font-medium ${tones[tone]}`}>
      {children}
    </div>
  );
}

/** Seconds left until `endsAt`, corrected for the gap between this device's clock and the server's. */
export function useCountdown(endsAt: string | null, serverNow: string) {
  const [offset] = useState(() => new Date(serverNow).getTime() - Date.now());
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!endsAt) return;
    const end = new Date(endsAt).getTime();
    // Tick only while time remains (a stopped clock costs nothing on phones).
    const t = setInterval(() => {
      const n = Date.now();
      setNow(n);
      if (n + offset >= end) clearInterval(t);
    }, 500);
    return () => clearInterval(t);
  }, [endsAt, offset]);
  if (!endsAt) return 0;
  return Math.max(0, Math.ceil((new Date(endsAt).getTime() - (now + offset)) / 1000));
}

export const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export function Empty({ icon, title, text }: { icon: ReactNode; title: string; text?: string }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl bg-[#f8f3ec] px-6 py-10 text-center">
      <div className="mb-3 text-[#c9b597]">{icon}</div>
      <p className="smc-serif text-[19px] font-bold text-[#1a1714]">{title}</p>
      {text && <p className="mt-1 max-w-md text-[14px] text-[#7a6e62]">{text}</p>}
    </div>
  );
}

/** Nothing running yet: a board in the starting position instead of an empty screen. */
export function IdleBoard({ icon, title, text, children }: { icon: ReactNode; title: string; text?: string; children?: ReactNode }) {
  return (
    <section className="smc-card !rounded-[22px] p-3 sm:p-5">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-[minmax(0,1fr)_minmax(220px,280px)] md:items-center lg:gap-6">
        <div className="smc-board-fit [--board-chrome:300px] [--board-max:600px]">
          <PuzzleBoard viewOnly />
        </div>
        <div className="flex flex-col items-center gap-2 text-center md:items-start md:text-left">
          <div className="text-[#c9b597]">{icon}</div>
          <p className="smc-serif text-[20px] font-bold text-[#1a1714]">{title}</p>
          {text && <p className="max-w-md text-[14px] text-[#7a6e62]">{text}</p>}
          {children}
          <BoardThemePicker className="mt-2" flip={false} />
        </div>
      </div>
    </section>
  );
}

export const inputCls =
  "h-10 w-full rounded-xl border border-[#e3d8c9] bg-white px-3 text-[14px] text-[#1a1714] outline-none focus:border-[#d99418]";

/** Green countdown chip (amber under 30s, red under 10s); "No timer" when there is none. */
export function TimerChip({ endsAt, serverNow, closed }: { endsAt: string | null; serverNow: string; closed?: boolean }) {
  const left = useCountdown(endsAt, serverNow);
  if (!endsAt) {
    return <span className="inline-flex h-10 items-center gap-2 rounded-full bg-[#f3ece2] px-4 text-[14px] font-bold text-[#4a4038]">⏱ No timer</span>;
  }
  const done = closed || left <= 0;
  const tone = done ? "bg-[#efe7dc] text-[#7a6e62]" : left <= 10 ? "bg-[#d9342b] text-white" : left <= 30 ? "bg-[#e7a321] text-white" : "bg-[#1f9d4c] text-white";
  return (
    <span className={`inline-flex h-10 min-w-[104px] items-center justify-center gap-2 rounded-full px-4 text-[16px] font-bold tabular-nums shadow-sm transition-colors ${tone}`} aria-live="off">
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
        <circle cx="12" cy="13" r="8" /><path d="M12 9v4l2.5 2M9 2h6" strokeLinecap="round" />
      </svg>
      {closed && left > 0 ? "Closed" : done ? "Time's up" : `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`}
    </span>
  );
}

/** Gold "◆ 10 pts" chip. */
export function PointsChip({ points, label = "pts" }: { points: number; label?: string }) {
  return (
    <span className="inline-flex h-10 items-center gap-2 rounded-full bg-[#fbe8c4] px-4 text-[16px] font-bold text-[#1a1714]">
      <Gem />
      {points} {label}
    </span>
  );
}

export function Gem({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M6 3h12l4 6-10 12L2 9z" fill="#f4b223" />
      <path d="M2 9h20M8.5 3 6 9l6 12 6-12-2.5-6" fill="none" stroke="#c98516" strokeWidth="1.2" strokeLinejoin="round" />
    </svg>
  );
}

/** Simple dialog: closes on the X, Escape, or a tap outside. */
export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-[#1a1714]/45 p-0 sm:items-center sm:p-6" onClick={onClose} role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className={`max-h-[92dvh] w-full overflow-y-auto rounded-t-[24px] bg-[#fdfaf5] p-4 shadow-2xl sm:rounded-[24px] sm:p-6 ${wide ? "sm:max-w-4xl" : "sm:max-w-lg"}`}
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="smc-serif text-[22px] font-bold text-[#1a1714]">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-10 w-10 items-center justify-center rounded-full text-[22px] text-[#4a4038] hover:bg-[#f3ece2]">×</button>
        </div>
        {children}
      </div>
    </div>
  );
}
