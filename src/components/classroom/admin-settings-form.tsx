"use client";

import { useState, useTransition } from "react";
import { saveClassroomSettingsAction } from "@/actions/classroom-actions";

type S = { enabled: boolean; coachesCanAwardStars: boolean; coachesCanResetScores: boolean };

/** Super Admin switches for who may do what in the classroom. */
export function ClassroomSettingsForm({ initial }: { initial: S }) {
  const [s, setS] = useState(initial);
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const rows: { key: keyof S; label: string; help: string }[] = [
    { key: "enabled", label: "Interactive classroom on", help: "When off, Join Class still opens Google Meet, but new classrooms can't be opened (admins can still view saved ones)." },
    { key: "coachesCanAwardStars", label: "Coaches can award stars", help: "Admins can always award stars." },
    { key: "coachesCanResetScores", label: "Coaches can reset batch scores", help: "Resetting never deletes history." },
  ];
  return (
    <section className="smc-card !rounded-[22px] p-4 sm:p-5">
      <h2 className="mb-3 text-[19px] font-bold text-[#1a1714]">Permissions</h2>
      <div className="space-y-3">
        {rows.map((r) => (
          <label key={r.key} className="flex cursor-pointer items-start gap-3">
            <input type="checkbox" checked={s[r.key]} onChange={(e) => setS({ ...s, [r.key]: e.target.checked })} className="mt-1 h-4 w-4 accent-[#c8892a]" />
            <span>
              <span className="block text-[15px] font-semibold text-[#1a1714]">{r.label}</span>
              <span className="block text-[13px] text-[#7a6e62]">{r.help}</span>
            </span>
          </label>
        ))}
      </div>
      <div className="mt-4 flex items-center gap-3">
        <button
          type="button"
          disabled={pending}
          onClick={() => start(async () => { await saveClassroomSettingsAction(s); setMsg("Saved."); })}
          className="smc-btn-gold min-h-10 px-5 text-[14px] font-semibold disabled:opacity-50"
        >
          Save
        </button>
        {msg && <span className="text-[13px] text-[#4a4038]">{msg}</span>}
      </div>
    </section>
  );
}
