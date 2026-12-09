import { Users, CheckCircle2, Clock, IndianRupee, Watch, Gift } from 'lucide-react';

interface ReferralStatsCardsProps {
  stats: {
    totalInvited: number;
    registered: number;
    joinedSuccessfully: number;
    pendingVerification: number;
    totalEarnedCash: number;
    physicalGiftsClaimed: number;
  };
}

export function ReferralStatsCards({ stats }: ReferralStatsCardsProps) {
  return (
    <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 sm:gap-5">
      {/* 1. Total Referrals */}
      <div className="relative overflow-hidden rounded-2xl border-2 border-blue-200/90 bg-white p-5 shadow-sm dark:border-blue-900/50 dark:bg-[#2b1d15] transition-all hover:shadow-md">
        <div className="flex items-center justify-between">
          <span className="text-xs sm:text-sm font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
            <span>👥</span>
            <span>Total Referrals</span>
          </span>
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-100/90 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300 font-bold shadow-xs">
            <Users className="h-5 w-5" />
          </div>
        </div>
        <div className="mt-3 text-3xl sm:text-4xl font-black text-slate-900 dark:text-white tracking-tight">
          {stats.totalInvited}
        </div>
        <p className="mt-1 text-xs sm:text-sm font-semibold text-slate-500 dark:text-slate-400">
          Invited chessmates ♟️
        </p>
      </div>

      {/* 2. Joined Successfully */}
      <div className="relative overflow-hidden rounded-2xl border-2 border-emerald-300/90 bg-gradient-to-br from-emerald-50/70 to-white p-5 shadow-sm dark:border-emerald-800/60 dark:from-emerald-950/30 dark:to-[#2b1d15] transition-all hover:shadow-md">
        <div className="flex items-center justify-between">
          <span className="text-xs sm:text-sm font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
            <span>✅</span>
            <span>Joined Successfully</span>
          </span>
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-200/80 text-emerald-800 dark:bg-emerald-900/70 dark:text-emerald-200 shadow-xs">
            <CheckCircle2 className="h-5 w-5" />
          </div>
        </div>
        <div className="mt-3 text-3xl sm:text-4xl font-black text-emerald-900 dark:text-emerald-200 tracking-tight">
          {stats.joinedSuccessfully}
        </div>
        <p className="mt-1 text-xs sm:text-sm font-semibold text-emerald-700 dark:text-emerald-400">
          Batch enrolled & verified 🎉
        </p>
      </div>

      {/* 3. Pending Verification */}
      <div className="relative overflow-hidden rounded-2xl border-2 border-amber-300/90 bg-gradient-to-br from-amber-50/70 to-white p-5 shadow-sm dark:border-amber-800/60 dark:from-amber-950/30 dark:to-[#2b1d15] transition-all hover:shadow-md">
        <div className="flex items-center justify-between">
          <span className="text-xs sm:text-sm font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
            <span>⏳</span>
            <span>Pending Verification</span>
          </span>
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-200/80 text-amber-800 dark:bg-amber-900/70 dark:text-amber-200 shadow-xs">
            <Clock className="h-5 w-5" />
          </div>
        </div>
        <div className="mt-3 text-3xl sm:text-4xl font-black text-amber-900 dark:text-amber-200 tracking-tight">
          {stats.pendingVerification + stats.registered}
        </div>
        <p className="mt-1 text-xs sm:text-sm font-semibold text-amber-700 dark:text-amber-400">
          Awaiting fee or batch setup 📋
        </p>
      </div>

      {/* 4. Rewards Disbursed */}
      <div className="relative overflow-hidden rounded-2xl border-2 border-orange-300/90 bg-gradient-to-br from-orange-50/80 to-amber-50/40 p-5 shadow-sm dark:border-orange-800/60 dark:from-orange-950/30 dark:to-[#2b1d15] transition-all hover:shadow-md">
        <div className="flex items-center justify-between">
          <span className="text-xs sm:text-sm font-bold text-orange-900 dark:text-orange-300 flex items-center gap-1.5">
            <span>💰</span>
            <span>Rewards Disbursed</span>
          </span>
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-200/90 text-orange-900 dark:bg-orange-900/70 dark:text-orange-200 shadow-xs">
            <Gift className="h-5 w-5" />
          </div>
        </div>
        <div className="mt-3 text-3xl sm:text-4xl font-black text-orange-950 dark:text-orange-100 tracking-tight">
          ₹{stats.totalEarnedCash.toLocaleString('en-IN')}
        </div>
        <p className="mt-1 text-xs sm:text-sm font-semibold text-orange-800 dark:text-orange-300 flex items-center gap-1.5">
          {stats.physicalGiftsClaimed > 0 ? (
            <>
              <span>⌚</span>
              <span>+{stats.physicalGiftsClaimed} Smartwatch Claimed!</span>
            </>
          ) : (
            <>
              <span>💵</span>
              <span>Cash paid to date</span>
            </>
          )}
        </p>
      </div>
    </div>
  );
}
