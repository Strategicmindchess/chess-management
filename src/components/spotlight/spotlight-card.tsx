"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, Medal, Trophy, X } from "lucide-react";
import type { Spotlight, SpotlightPlace } from "@/lib/spotlight-data";

const MEDAL: Record<SpotlightPlace, string> = {
  gold: "bg-[#fbe3a2] text-[#8a5a00]",
  silver: "bg-[#e6e6e8] text-[#5b5f66]",
  bronze: "bg-[#f3d3bb] text-[#8c4a1f]",
  none: "bg-[#f3ece2] text-[#8a7a68]",
};

/** Faint chessboard behind the dark card. */
const CHECKS = {
  backgroundImage: "conic-gradient(#f3c669 25%, transparent 0 50%, #f3c669 0 75%, transparent 0)",
  backgroundSize: "56px 56px",
  maskImage: "linear-gradient(to left, #000, transparent 60%)",
  WebkitMaskImage: "linear-gradient(to left, #000, transparent 60%)",
};

export function SpotlightCard({ spotlight: s }: { spotlight: Spotlight }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const photo = `/api/media/${s.photo}`;
  const close = () => {
    setOpen(false);
    button.current?.focus();
  };

  return (
    <section
      data-testid="spotlight"
      aria-label={`${s.title}: ${s.name}`}
      className="relative mb-5 overflow-hidden rounded-[18px] border border-[#e0a43a]/60 bg-gradient-to-br from-[#2a170b] via-[#3a2210] to-[#4f2f16] text-white shadow-[0_18px_40px_-22px_rgba(40,20,5,0.8)]"
    >
      <div aria-hidden className="pointer-events-none absolute inset-0 opacity-[0.07]" style={CHECKS} />
      <div className="relative flex items-center gap-3 p-3 sm:gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element -- private picture, needs the viewer's login */}
        <img
          src={photo}
          alt={`${s.name} with trophies and medals`}
          width={88}
          height={88}
          className="h-[76px] w-[76px] shrink-0 rounded-xl border-2 border-[#e0a43a] object-cover object-[50%_20%] sm:h-[88px] sm:w-[88px]"
        />
        <div className="flex min-w-0 flex-1 flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.1em] text-[#f3c669] sm:text-[12px] sm:tracking-[0.14em]">
              <Trophy className="h-3.5 w-3.5 shrink-0" /> {s.title}
            </p>
            <h2 className="smc-serif break-words text-[20px] font-bold leading-tight !text-white sm:text-[26px]">{s.name}</h2>
            {s.tagline && <p className="hidden text-[13px] leading-snug text-[#f1e3cf] sm:block">{s.tagline}</p>}
          </div>
          {s.results.length > 0 && (
            <button
              ref={button}
              type="button"
              onClick={() => setOpen(true)}
              data-testid="spotlight-open"
              className="inline-flex min-h-8 shrink-0 items-center gap-1.5 self-start rounded-full bg-[#f3c669] px-3.5 text-[12.5px] font-bold text-[#2a170b] transition hover:bg-[#f8d98a] sm:min-h-9 sm:self-center sm:px-4 sm:text-[13px]"
            >
              All achievements <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
      {open && <Achievements s={s} photo={photo} onClose={close} />}
    </section>
  );
}

function Achievements({ s, photo, onClose }: { s: Spotlight; photo: string; onClose: () => void }) {
  const closeButton = useRef<HTMLButtonElement>(null);
  const latest = useRef(onClose);
  useEffect(() => {
    latest.current = onClose;
  });

  useEffect(() => {
    closeButton.current?.focus();
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && latest.current();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = before;
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/55 p-3 sm:p-6" onClick={onClose} role="dialog" aria-modal="true" aria-label={`${s.name}: achievements`} data-testid="spotlight-dialog">
      <div className="relative max-h-full w-full max-w-4xl overflow-y-auto overscroll-contain rounded-[22px] border border-[#e0a43a]/60 bg-[#fffdf9] text-[#1a1714] shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <button ref={closeButton} type="button" onClick={onClose} aria-label="Close" className="smc-control absolute right-3 top-3 z-10 rounded-full p-2">
          <X className="h-5 w-5" />
        </button>
        <div className="grid md:grid-cols-[300px_minmax(0,1fr)]">
          {/* eslint-disable-next-line @next/next/no-img-element -- private picture, needs the viewer's login */}
          <img src={photo} alt={`${s.name} with trophies and medals`} className="h-56 w-full object-cover object-[50%_25%] sm:h-72 md:h-full" />
          <div className="min-w-0 p-5 sm:p-6">
            <p className="pr-10 text-[12px] font-bold uppercase tracking-[0.14em] text-[#a87412]">{s.title}</p>
            <h2 className="smc-serif mt-1 text-[28px] font-bold leading-tight sm:text-[34px]">{s.name}</h2>
            {s.tagline && <p className="mt-1 text-[14px] text-[#4a4038]">{s.tagline}</p>}
            <dl className="mt-4 grid grid-cols-2 gap-2">
              {s.stats.map((x) => (
                <div key={x.label} className="flex flex-col-reverse justify-end rounded-xl border border-[#efe0c2] bg-[#fbf3e2] px-3 py-2">
                  <dt className="text-[12px] text-[#6b5a48]">{x.label}</dt>
                  <dd className="text-[17px] font-bold text-[#7a4a12]">{x.value}</dd>
                </div>
              ))}
            </dl>
            <h3 className="mt-5 text-[18px] font-bold">Tournament highlights</h3>
            <ul className="mt-2 grid gap-x-5 sm:grid-cols-2">
              {s.results.map((r, i) => (
                <li key={i} className="flex items-start gap-2.5 border-b border-[#f0e6d6] py-2.5" data-testid="spotlight-result">
                  <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${MEDAL[r.place]}`}>
                    <Medal className="h-4 w-4" />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[14px] font-semibold leading-snug">{r.event}</span>
                    <span className="block text-[12.5px] text-[#6b5a48]">{r.detail}</span>
                  </span>
                </li>
              ))}
            </ul>
            {s.more && <p className="mt-3 text-[13px] text-[#4a4038]">{s.more}</p>}
            {s.awarded && <p className="mt-2 text-[12.5px] text-[#7a6e62]">{s.awarded}</p>}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
