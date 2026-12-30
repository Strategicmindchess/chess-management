"use client";

import { useEffect, useRef, useState } from "react";
import { fmtCountdown } from "@/components/tournaments/tournament-lobby";
import type { TournamentView } from "@/lib/tournaments/service";

const clock = (ms: number) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/**
 * The big round timer in the top right corner of the tournament. It keeps the
 * same place and size before the start, while a round is played and between
 * rounds. When the page is scrolled down it stays in the corner of the screen
 * while it is counting down. It ticks by itself, so nothing else is redrawn.
 */
export function RoundTimer({ t, inClass, offset }: { t: TournamentView["tournament"]; inClass: boolean; offset: number }) {
  const [now, setNow] = useState(() => Date.now() + offset);
  const place = useRef<HTMLDivElement>(null);
  const [away, setAway] = useState(false);
  useEffect(() => {
    const tick = () => setNow(Date.now() + offset);
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 500);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [offset]);
  useEffect(() => {
    if (!place.current) return;
    // The site header covers the top 88px.
    const io = new IntersectionObserver((e) => setAway(!e[0].isIntersecting), { rootMargin: "-96px 0px 0px 0px" });
    io.observe(place.current);
    return () => io.disconnect();
  }, []);

  const toStart = new Date(t.startsAt).getTime() - now;
  const break_ = t.status === "RUNNING" && !!t.nextRoundAt;
  let label = "";
  let value = "";
  let counting = false;
  if (t.status === "SCHEDULED" && inClass) [label, value] = ["Waiting for", "Coach"];
  else if (t.status === "SCHEDULED") {
    label = "Starts in";
    value = toStart < 3600_000 ? clock(toStart) : fmtCountdown(toStart).replace(/^in /, "");
    counting = toStart < 10 * 60_000;
  } else if (break_) {
    label = `Round ${t.currentRound + 1} starts in`;
    value = clock(t.nextRoundAt! - now);
    counting = true;
  } else if (t.status === "RUNNING") [label, value] = ["Round", `${t.currentRound} / ${t.rounds}`];
  if (!value) return null;

  const box = (
    <div
      className={`flex h-[74px] w-[172px] flex-col items-center justify-center rounded-2xl border-2 text-center shadow-[0_10px_24px_-12px_rgba(40,20,5,0.7)] sm:h-[88px] sm:w-[210px] ${
        counting ? "border-[#e0a43a] bg-[#3a2210] text-[#f8d98a]" : "border-[#e7dac6] bg-[#fbf3e4] text-[#3a2210]"
      }`}
    >
      <span className="text-[11px] font-bold uppercase tracking-wider opacity-90 sm:text-xs">{label}</span>
      <span suppressHydrationWarning className={`font-bold leading-none tabular-nums ${value.length > 8 ? "mt-1.5 text-[20px] sm:text-[24px]" : "mt-1 text-[34px] sm:text-[42px]"}`} data-testid="round-timer-value">
        {value}
      </span>
    </div>
  );
  return (
    <>
      <div ref={place} className="shrink-0 self-end sm:self-start" data-testid="round-timer" data-counting={counting}>
        {box}
      </div>
      {away && counting && (
        <div className="pointer-events-none fixed right-3 top-[96px] z-40 sm:right-6" aria-hidden data-testid="round-timer-floating">
          {box}
        </div>
      )}
    </>
  );
}
