"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, Radio } from "lucide-react";
import { formatClassTiming } from "@/lib/timezone";

type LiveClass = { classInstanceId: string; batchName: string; startTime: string; endTime: string; meetLink: string | null };

/**
 * A slim bar on every coach / student page while one of their classes is on
 * (10 minutes before the start until the end time), so the live classroom is
 * always one tap away — even after leaving it or closing the tab.
 */
export function ClassroomRejoinBar({ role }: { role: "student" | "teacher" }) {
  const pathname = usePathname();
  const [classes, setClasses] = useState<LiveClass[]>([]);

  useEffect(() => {
    let stop = false;
    const load = async () => {
      try {
        const res = await fetch("/api/classroom/current", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { classes: LiveClass[] };
        if (!stop) setClasses(data.classes ?? []);
      } catch {
        /* offline: keep what we have */
      }
    };
    void load();
    const timer = setInterval(() => !document.hidden && void load(), 60_000);
    const onVisible = () => !document.hidden && void load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stop = true;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  const here = pathname?.includes("/classroom/");
  const shown = classes.filter((c) => !pathname?.endsWith(`/classroom/${c.classInstanceId}`));
  if (here || shown.length === 0) return null;

  return (
    <div className="mb-4 space-y-2 sm:mb-5">
      {shown.map((c) => (
        <div
          key={c.classInstanceId}
          className="flex flex-col gap-3 rounded-2xl border border-[#e8c98f] bg-gradient-to-r from-[#fbf1df] to-[#f8e6c4] px-4 py-3 shadow-[0_8px_20px_-14px_rgba(168,116,18,0.6)] sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex min-w-0 items-center gap-3">
            <span className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/80 text-[#a87412]">
              <Radio className="h-5 w-5" />
              <span className="absolute right-0.5 top-0.5 h-2.5 w-2.5 animate-pulse rounded-full bg-[#22a447] ring-2 ring-white" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[15px] font-bold text-[#1a1714]">{c.batchName} · class is on</p>
              <p className="text-[13px] text-[#4a4038]">{formatClassTiming(c.startTime, c.endTime)} · the live classroom stays open until the class ends</p>
            </div>
          </div>
          <Link
            href={`/${role}/classroom/${c.classInstanceId}`}
            className="inline-flex h-10 shrink-0 items-center justify-center gap-2 self-start rounded-full bg-[#1a1714] px-5 text-[14px] font-semibold text-white transition hover:bg-[#2c241d] sm:self-auto"
          >
            Open live classroom <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      ))}
    </div>
  );
}
