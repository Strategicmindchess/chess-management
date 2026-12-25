"use client";

import { ChevronFirst, ChevronLast, ChevronLeft, ChevronRight } from "lucide-react";

/** The ⏮ ◀ ▶ ⏭ row that sits right under a board: steps through the moves of a game. */
export function BoardNav({ index, total, onGo, className = "" }: { index: number; total: number; onGo: (index: number) => void; className?: string }) {
  const steps = [
    { icon: ChevronFirst, label: "Start", to: 0, off: index <= 0 },
    { icon: ChevronLeft, label: "Back one move", to: index - 1, off: index <= 0 },
    { icon: ChevronRight, label: "Next move", to: index + 1, off: index >= total },
    { icon: ChevronLast, label: "End", to: total, off: index >= total },
  ];
  const button = (s: (typeof steps)[number]) => (
    <button
      key={s.label}
      type="button"
      aria-label={s.label}
      title={s.label}
      disabled={s.off}
      onClick={() => onGo(s.to)}
      className="smc-control flex h-10 flex-1 touch-manipulation items-center justify-center rounded-lg disabled:opacity-40"
    >
      <s.icon className="h-5 w-5" />
    </button>
  );
  return (
    <div className={`flex items-center gap-1.5 ${className}`} data-testid="replay">
      {steps.slice(0, 2).map(button)}
      <span className="min-w-[64px] text-center text-sm font-semibold tabular-nums text-[#4a4038]">
        {index} / {total}
      </span>
      {steps.slice(2).map(button)}
    </div>
  );
}
