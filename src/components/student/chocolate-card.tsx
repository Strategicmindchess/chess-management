"use client";

import { useState, useTransition } from "react";
import { claimChocolateReward } from "@/actions/chocolate-actions";
import { Loader2, Gift, CheckCircle2, Trophy, ChevronDown } from "lucide-react";

type ChocolateStatus = {
  studentProfileId: string;
  month: string;
  totalPoints: number;
  maxPoints: number;
  rewardThreshold: number;
  isEligible: boolean;
  claimStatus: string;
  claimTicket: { ticketNumber: string; status: string } | null;
  todayRecord: { points: number; isCorrect: boolean } | null;
  history: { month: string; totalPoints: number; isEligible: boolean; claimStatus: string }[];
};

const CLAIM_STATUS_LABEL: Record<string, { label: string; color: string }> = {
  NOT_CLAIMED: { label: "Not Claimed", color: "text-slate-400" },
  SUBMITTED: { label: "Claim Submitted ✅", color: "text-brand-400" },
  UNDER_REVIEW: { label: "Under Review 🔍", color: "text-amber-400" },
  APPROVED: { label: "Approved 🎉", color: "text-emerald-400" },
  DISPATCHED: { label: "Dispatched 🚚", color: "text-blue-400" },
  DELIVERED: { label: "Delivered 🎁", color: "text-emerald-400" },
};

function ClaimForm({ onSubmit, loading }: {
  onSubmit: (data: {
    fullAddress: string; city: string; state: string;
    pincode: string; mobileNumber: string; additionalInfo?: string;
  }) => void;
  loading: boolean;
}) {
  const [form, setForm] = useState({
    fullAddress: "", city: "", state: "", pincode: "", mobileNumber: "", additionalInfo: "",
  });
  const inp = "w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#111723] text-slate-900 dark:text-slate-200 placeholder:text-slate-400 dark:placeholder:text-slate-500 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500 shadow-xs";

  return (
    <form
      onSubmit={e => { e.preventDefault(); onSubmit(form); }}
      className="mt-4 space-y-3 bg-slate-50/80 dark:bg-[#111723]/60 rounded-xl border border-brand-200 dark:border-brand-500/20 p-4 shadow-xs"
    >
      <p className="text-sm font-semibold text-slate-900 dark:text-white mb-3">🏠 Delivery Address</p>
      <textarea
        className={`${inp} resize-none`} rows={3}
        placeholder="Full address (house no, street, area...)"
        value={form.fullAddress}
        onChange={e => setForm(p => ({ ...p, fullAddress: e.target.value }))}
        required
      />
      <div className="grid grid-cols-2 gap-2">
        <input className={inp} placeholder="City" value={form.city}
          onChange={e => setForm(p => ({ ...p, city: e.target.value }))} required />
        <input className={inp} placeholder="State" value={form.state}
          onChange={e => setForm(p => ({ ...p, state: e.target.value }))} required />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <input className={inp} placeholder="Pincode" value={form.pincode}
          onChange={e => setForm(p => ({ ...p, pincode: e.target.value }))} required />
        <input className={inp} placeholder="Mobile Number" value={form.mobileNumber}
          onChange={e => setForm(p => ({ ...p, mobileNumber: e.target.value }))} required />
      </div>
      <input className={inp} placeholder="Additional details (optional)" value={form.additionalInfo}
        onChange={e => setForm(p => ({ ...p, additionalInfo: e.target.value }))} />
      <button
        type="submit"
        disabled={loading}
        className="w-full py-3 bg-brand-600 hover:bg-brand-700 text-white font-semibold rounded-xl text-sm flex items-center justify-center gap-2 disabled:opacity-50 shadow-sm cursor-pointer"
      >
        {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Gift className="w-4 h-4" />}
        Submit Chocolate Claim 🍫
      </button>
    </form>
  );
}

export function StudentChocolateCard({ status }: { status: ChocolateStatus }) {
  const [showForm, setShowForm] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [claimed, setClaimed] = useState(status.claimStatus !== "NOT_CLAIMED");
  const [ticketNo, setTicketNo] = useState(status.claimTicket?.ticketNumber ?? null);
  const [localStatus, setLocalStatus] = useState(status.claimStatus);
  const [localTotal, setLocalTotal] = useState(status.totalPoints);

  const pct = Math.round((localTotal / status.maxPoints) * 100);
  const needMore = Math.max(status.rewardThreshold - localTotal, 0);
  const isEligible = localTotal >= status.rewardThreshold;

  function handleClaim(data: Parameters<typeof claimChocolateReward>[0]) {
    startTransition(async () => {
      const res = await claimChocolateReward(data);
      if ("error" in res) {
        alert(res.error);
      } else {
        setClaimed(true);
        setTicketNo(res.ticketNumber);
        setLocalStatus("SUBMITTED");
        setShowForm(false);
      }
    });
  }

  return (
    <div className="smc-card flex flex-col !rounded-[22px] p-5 sm:p-6">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-stretch">
        {/* Title */}
        <div className="flex items-start gap-3 sm:w-[44%]">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#5a3a24] text-[#f3c669]">
            <Gift className="h-6 w-6" />
          </span>
          <div className="min-w-0">
            <h2 className="text-[19px] font-bold leading-tight text-[#1a1714] dark:text-white sm:text-[23px]">Chocolate Questions</h2>
            <p className="mt-1 text-[14px] text-[#1a1714] dark:text-slate-300">Solve. Earn. Grow.</p>
            <p className="mt-1 text-[12px] text-[#7a6e62]">{status.month}</p>
            {isEligible && (
              <span className="mt-2 inline-flex items-center rounded-full bg-[#e3f4e1] px-2.5 py-1 text-[12px] font-bold text-[#1f7a32]">
                Eligible for reward
              </span>
            )}
          </div>
        </div>

        {/* Points */}
        <div className="flex-1 border-t border-[#efe5d7] pt-4 sm:border-l-2 sm:border-t-0 sm:border-[#e0a43a] sm:pl-6 sm:pt-1 dark:border-white/10">
          <p className="flex items-center gap-2 text-[14px] font-medium text-[#1a1714] dark:text-slate-300">
            <Trophy className="h-4 w-4 text-[#e0a43a]" /> Total Points
          </p>
          <p className="mt-1 text-[#1a1714] dark:text-white">
            <span className="text-[32px] font-bold leading-none">{localTotal}</span>
            <span className="text-[20px] font-semibold"> / {status.maxPoints}</span>
          </p>
          <div className="relative mt-3 h-3 w-full overflow-hidden rounded-full bg-[#ece6dd] dark:bg-white/10">
            <div className="h-3 rounded-full bg-gradient-to-r from-[#e0a032] to-[#f1bd5c] transition-all duration-700" style={{ width: `${pct}%` }} />
            <div
              className="absolute top-0 h-3 w-0.5 bg-[#5a3a24]/50"
              style={{ left: `${(status.rewardThreshold / status.maxPoints) * 100}%` }}
              title={`Reward at ${status.rewardThreshold}`}
            />
          </div>
          <div className="mt-2 flex flex-wrap justify-between gap-x-3 gap-y-1 text-[12px] text-[#4a4038] dark:text-slate-400">
            <span>
              Today:{" "}
              <span className={`font-bold ${status.todayRecord ? (status.todayRecord.points > 0 ? "text-[#16a34a]" : "text-[#dc2626]") : ""}`}>
                {status.todayRecord ? (status.todayRecord.points > 0 ? `+${status.todayRecord.points}` : status.todayRecord.points) : "Not marked"}
              </span>
            </span>
            <span className="font-semibold">
              {isEligible ? "Chocolate unlocked" : needMore > 0 ? `${needMore} more to unlock` : "In progress"}
            </span>
          </div>
        </div>
      </div>

      <div className="mt-4 space-y-3 empty:hidden">
      {/* Claim section */}
      {isEligible && (
        <div>
          {claimed ? (
            <div>
              <div className={`flex items-center gap-2 px-4 py-3 rounded-xl border text-sm font-medium ${
                CLAIM_STATUS_LABEL[localStatus]?.color ?? "text-slate-700 dark:text-slate-300"
              } bg-slate-50 dark:bg-[#111723]/60 border-slate-200 dark:border-slate-700/50 shadow-xs`}>
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{CLAIM_STATUS_LABEL[localStatus]?.label ?? localStatus}</span>
                {ticketNo && <span className="text-xs text-slate-500 ml-auto">#{ticketNo.slice(-6)}</span>}
              </div>
            </div>
          ) : (
            <>
              <button
                onClick={() => setShowForm(v => !v)}
                className="smc-btn-gold w-full h-11 text-[15px] flex items-center justify-center gap-2 cursor-pointer"
              >
                <Gift className="w-4 h-4" />
                Claim Chocolate
              </button>
              {showForm && <ClaimForm onSubmit={handleClaim} loading={isPending} />}
            </>
          )}
        </div>
      )}

      {/* Monthly history */}
      {status.history.length > 1 && (
        <div>
          <button
            onClick={() => setShowHistory(v => !v)}
            className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors cursor-pointer"
          >
            <Trophy className="w-3.5 h-3.5" />
            Previous months
            <ChevronDown className={`w-3.5 h-3.5 transition-transform ${showHistory ? "rotate-180" : ""}`} />
          </button>
          {showHistory && (
            <div className="mt-2 space-y-1.5">
              {status.history.map(h => (
                <div key={h.month} className="flex justify-between items-center bg-slate-50 dark:bg-[#111723]/40 border border-slate-200/60 dark:border-transparent rounded-lg px-3 py-2 text-xs">
                  <span className="text-slate-500 dark:text-slate-400">{h.month}</span>
                  <span className="font-semibold text-slate-800 dark:text-slate-200">{h.totalPoints}/{status.maxPoints}</span>
                  <span>{h.isEligible ? "🍫" : "—"}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
      </div>
    </div>
  );
}
