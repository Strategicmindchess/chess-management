'use client';

import { Users, CheckCircle2, Clock, XCircle, Award, Sparkles } from 'lucide-react';

interface ReferralActivityTableProps {
  referrals: Array<{
    id: string;
    candidateDisplayName: string;
    candidateMaskedEmail: string;
    status: string;
    registeredAt: string | null;
    joinedAt: string | null;
    createdAt: string;
  }>;
}

export function ReferralActivityTable({ referrals }: ReferralActivityTableProps) {
  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'JOINED_SUCCESSFULLY':
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs sm:text-sm font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Joined Successfully (Qualified)
          </span>
        );
      case 'REGISTERED':
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100 px-3 py-1 text-xs sm:text-sm font-bold text-blue-800 dark:bg-blue-950/60 dark:text-blue-300">
            <Clock className="h-3.5 w-3.5" />
            Registered (Pending Fee / Batch)
          </span>
        );
      case 'PENDING':
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1 text-xs sm:text-sm font-bold text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
            <Clock className="h-3.5 w-3.5" />
            Invite Pending
          </span>
        );
      case 'REWARD_APPROVED':
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-purple-100 px-3 py-1 text-xs sm:text-sm font-bold text-purple-800 dark:bg-purple-950/60 dark:text-purple-300">
            <Award className="h-3.5 w-3.5" />
            Reward Approved
          </span>
        );
      case 'REWARD_DELIVERED':
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-green-100 px-3 py-1 text-xs sm:text-sm font-bold text-green-800 dark:bg-green-950/60 dark:text-green-300">
            <Sparkles className="h-3.5 w-3.5" />
            Reward Delivered
          </span>
        );
      case 'DISQUALIFIED':
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-100 px-3 py-1 text-xs sm:text-sm font-bold text-rose-800 dark:bg-rose-950/60 dark:text-rose-300">
            <XCircle className="h-3.5 w-3.5" />
            Disqualified (Refund / Cancelled)
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center rounded-full bg-slate-100 px-3 py-1 text-xs sm:text-sm font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
            {status}
          </span>
        );
    }
  };

  return (
    <div className="overflow-hidden rounded-3xl border border-slate-200/90 bg-white shadow-sm dark:border-slate-800 dark:bg-[#161a26]">
      <div className="border-b border-slate-100 p-6 dark:border-slate-800/80">
        <div className="flex items-center gap-2">
          <span className="text-xl">👥</span>
          <h2 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white">
            Referral History & Attribution
          </h2>
        </div>
        <p className="mt-1 text-sm font-medium text-slate-600 dark:text-slate-400">
          Track your invited chessmates with privacy protection. Status reflects registration and qualification in real time.
        </p>
      </div>

      {referrals.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-12 text-center">
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100/80 text-amber-800 dark:bg-amber-950/50 dark:text-amber-400 text-2xl shadow-inner">
            👥
          </div>
          <h3 className="mt-4 text-base sm:text-lg font-black text-slate-800 dark:text-slate-200">
            No referrals yet
          </h3>
          <p className="mt-1.5 max-w-md text-sm font-medium text-slate-500 dark:text-slate-400">
            Share your unique code or link above with friends and chessmates to start unlocking cash rewards and smartwatches! 💰⌚
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/75 text-slate-600 dark:border-slate-800 dark:bg-[#121620] dark:text-slate-400">
              <tr>
                <th className="px-5 py-3.5 font-bold">Candidate</th>
                <th className="px-5 py-3.5 font-bold">Email</th>
                <th className="px-5 py-3.5 font-bold">Status</th>
                <th className="px-5 py-3.5 font-bold">Invited Date</th>
                <th className="px-5 py-3.5 font-bold">Enrolled Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-medium">
              {referrals.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/20">
                  <td className="px-5 py-4 font-bold text-slate-900 dark:text-white">
                    {r.candidateDisplayName}
                  </td>
                  <td className="px-5 py-4 font-mono text-slate-600 dark:text-slate-300">
                    {r.candidateMaskedEmail}
                  </td>
                  <td className="px-5 py-4">{getStatusBadge(r.status)}</td>
                  <td className="px-5 py-4 text-slate-500 dark:text-slate-400">
                    {new Date(r.createdAt).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })}
                  </td>
                  <td className="px-5 py-4 text-slate-500 dark:text-slate-400">
                    {r.joinedAt
                      ? new Date(r.joinedAt).toLocaleDateString('en-IN', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                        })
                      : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
