"use client";

import { useState, useTransition } from "react";
import { createPortal } from "react-dom";
import { UserRound, X } from "lucide-react";
import { setTournamentUsernameAction } from "@/actions/tournament-actions";

/** What join() says when the player hasn't chosen a tournament username yet. */
export const NEED_USERNAME = "Choose your tournament username first.";

type Res = { ok: boolean; error?: string };

/**
 * Joining a tournament needs a tournament username. When a join comes back
 * with "choose a username first", this asks for one and then joins again.
 */
export function useUsernameGate() {
  const [retry, setRetry] = useState<(() => void) | null>(null);
  const check = (r: Res, again: () => void): Res => {
    if (!r.ok && r.error === NEED_USERNAME) {
      setRetry(() => again);
      return { ok: true };
    }
    return r;
  };
  const dialog = retry ? (
    <UsernameDialog
      onClose={() => setRetry(null)}
      onSaved={() => {
        const f = retry;
        setRetry(null);
        f();
      }}
    />
  ) : null;
  return { check, dialog };
}

export function UsernameDialog({ onClose, onSaved }: { onClose: () => void; onSaved: (name: string) => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const save = () =>
    start(async () => {
      const r = await setTournamentUsernameAction(name.trim());
      if (!r.ok) return setError(r.error);
      onSaved(r.data);
    });
  return createPortal(
    <div className="fixed inset-0 z-[95] flex items-end justify-center bg-[#1a1714]/50 sm:items-center sm:p-6" role="presentation" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Choose your tournament username"
        onClick={(e) => e.stopPropagation()}
        className="w-full rounded-t-[24px] bg-[#fdfaf5] p-5 shadow-2xl sm:max-w-md sm:rounded-[24px]"
      >
        <div className="mb-3 flex items-start justify-between gap-3">
          <h2 className="smc-serif flex items-center gap-2 text-[22px] font-bold text-[#1a1714]">
            <UserRound className="h-6 w-6 text-[#a0692a]" /> Your tournament name
          </h2>
          <button type="button" onClick={onClose} aria-label="Close" className="flex h-9 w-9 items-center justify-center rounded-full text-[#4a4038] hover:bg-[#f3ece2]">
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="text-[14px] text-[#4a4038]">
          Pick the username other players see in SMC tournaments. <b>Choose carefully — it can&apos;t be changed later.</b>
        </p>
        <input
          autoFocus
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => e.key === "Enter" && name.trim() && save()}
          maxLength={20}
          placeholder="e.g. Knight_Rider"
          aria-label="Tournament username"
          className="mt-3 h-11 w-full rounded-xl border border-[#e3d8c9] bg-white px-3 text-[16px] text-[#1a1714] outline-none focus:border-[#d99418]"
        />
        <p className="mt-1 text-[12px] text-[#7a6e62]">3–20 letters, numbers, _ or -</p>
        {error && <p className="mt-2 text-[13px] font-medium text-[#a1281b]">{error}</p>}
        <button
          type="button"
          disabled={pending || name.trim().length < 3}
          onClick={save}
          className="mt-4 inline-flex min-h-11 w-full items-center justify-center rounded-2xl bg-[#3a2210] px-4 text-[15px] font-bold text-white hover:bg-[#5a3a24] disabled:opacity-50"
          data-testid="save-username"
        >
          {pending ? "Saving…" : "Save and join"}
        </button>
      </div>
    </div>,
    document.body,
  );
}
