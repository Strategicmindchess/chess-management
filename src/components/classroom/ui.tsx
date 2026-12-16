"use client";

import { useEffect, useState, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Chess, SQUARES } from "chess.js";
import type { Key } from "chessground/types";
import type { ClassroomState } from "@/lib/classroom/service";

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
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [endsAt]);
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

export const inputCls =
  "h-10 w-full rounded-xl border border-[#e3d8c9] bg-white px-3 text-[14px] text-[#1a1714] outline-none focus:border-[#d99418]";
