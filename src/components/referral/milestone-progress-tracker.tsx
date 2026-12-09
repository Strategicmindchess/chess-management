'use client';

import Image from 'next/image';
import {
  Trophy,
  CheckCircle2,
  Gift,
  Watch,
  IndianRupee,
  Sparkles,
  Crown,
  Flame,
  ArrowRight,
  Coins,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { MilestoneProgressItem } from '@/services/referral/milestone.service';

interface MilestoneProgressTrackerProps {
  totalQualifiedCount: number;
  milestones: MilestoneProgressItem[];
  activeMilestone: MilestoneProgressItem;
  overallProgressPercentage: number;
  onOpenClaimModal: (milestone: MilestoneProgressItem) => void;
}

export function MilestoneProgressTracker({
  totalQualifiedCount,
  milestones,
  activeMilestone,
  onOpenClaimModal,
}: MilestoneProgressTrackerProps) {
  return (
    <div className="relative rounded-3xl border border-slate-200/90 bg-white p-6 sm:p-8 shadow-lg dark:border-slate-800 dark:bg-[#2b1d15]">
      {/* Floating Top Pill Header */}
      <div className="absolute -top-4 left-6 sm:left-8 inline-flex items-center gap-2 rounded-full border border-amber-300 bg-gradient-to-r from-amber-400 via-amber-300 to-yellow-400 px-4 py-1 text-xs sm:text-sm font-black uppercase tracking-wider text-amber-950 shadow-md">
        <span>🏆</span>
        <span>REWARD MILESTONES & GIFTS</span>
        <span>✨</span>
      </div>

      {/* Main Section Header */}
      <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 dark:border-slate-800/80 pb-5">
        <div>
          <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <span>Unlock Cash & Smartwatches</span>
            <span className="text-lg">💰⌚</span>
          </h2>
          <p className="mt-1 text-sm sm:text-base font-medium text-slate-600 dark:text-slate-300 max-w-2xl">
            Rewards are cumulative! Every friend who completes enrollment unlocks cash rewards and high-end smartwatches.
          </p>
        </div>

        {/* Floating Qualified Count Pill */}
        <div className="inline-flex items-center gap-2 rounded-2xl border-2 border-amber-300 bg-amber-50/90 dark:bg-amber-950/50 dark:border-amber-700/60 px-4 py-2 shadow-sm self-start sm:self-auto">
          <span className="text-xl">♟️</span>
          <div>
            <div className="text-xs font-bold text-amber-700 dark:text-amber-400 uppercase tracking-wide">
              Your Referrals
            </div>
            <div className="text-base sm:text-lg font-black text-amber-950 dark:text-amber-200">
              {totalQualifiedCount} Qualified Chessmate{totalQualifiedCount === 1 ? '' : 's'}
            </div>
          </div>
        </div>
      </div>

      {/* Multi-tier Milestone Cards */}
      <div className="mt-8 grid grid-cols-1 gap-6 md:grid-cols-3 pt-2">
        {milestones.map((m) => {
          const isCurrentTarget = m.id === activeMilestone.id;
          const isUnlocked = m.isUnlocked;
          const isClaimed = m.isClaimed;
          const progressTowardThis = Math.min(
            100,
            Math.round((totalQualifiedCount / m.requiredReferrals) * 100)
          );

          // Tier configuration for visual flair
          const isTier1 = m.milestoneOrder === 1;
          const isTier2 = m.milestoneOrder === 2;
          const isTier3 = m.milestoneOrder === 3;

          const floatingBadgeBg = isUnlocked
            ? 'bg-gradient-to-r from-emerald-500 to-teal-600 text-white border-emerald-300 ring-2 ring-emerald-400/20'
            : isTier3
            ? 'bg-gradient-to-r from-purple-600 via-pink-600 to-amber-500 text-white border-purple-300 ring-2 ring-purple-400/30'
            : isTier2
            ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white border-blue-300 ring-2 ring-blue-400/20'
            : 'bg-gradient-to-r from-amber-500 to-orange-500 text-white border-amber-300 ring-2 ring-amber-400/20';

          const floatingBadgeLabel = isUnlocked
            ? '🎉 MILESTONE UNLOCKED'
            : isTier3
            ? '👑 TIER 3 • VIP GRAND COMBO'
            : isTier2
            ? '🔥 TIER 2 • POPULAR REWARD'
            : '✨ TIER 1 • STARTER BONUS';

          return (
            <div
              key={m.id}
              className={`relative flex flex-col justify-between overflow-visible rounded-2xl border-2 p-5 sm:p-6 transition-all duration-300 ${
                isUnlocked
                  ? 'border-emerald-400 bg-gradient-to-b from-emerald-50/70 via-white to-emerald-50/30 shadow-md dark:border-emerald-700 dark:from-emerald-950/30 dark:via-[#1a202c] dark:to-[#2b1d15]'
                  : isCurrentTarget
                  ? 'border-amber-400 bg-gradient-to-b from-amber-50/60 via-white to-orange-50/20 shadow-xl ring-4 ring-amber-400/15 dark:border-amber-600 dark:from-amber-950/20 dark:via-[#1c1926] dark:to-[#2b1d15]'
                  : 'border-slate-200/90 bg-slate-50/60 opacity-90 hover:opacity-100 hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900/40'
              }`}
            >
              {/* Floating Header Tag Over Top Border */}
              <div
                className={`absolute -top-3.5 left-5 inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1 text-xs font-black uppercase tracking-wider shadow-md ${floatingBadgeBg}`}
              >
                {floatingBadgeLabel}
              </div>

              {/* Top Row: Target & Requirement */}
              <div className="mt-2 flex items-center justify-between">
                <span className="text-xs sm:text-sm font-bold text-slate-500 dark:text-slate-400">
                  Target Goal
                </span>
                <span className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs sm:text-sm font-black text-slate-800 dark:text-slate-200">
                  <span>♟️</span>
                  <span>
                    {m.requiredReferrals} {m.requiredReferrals === 1 ? 'Student' : 'Students'}
                  </span>
                </span>
              </div>

              {/* Visual Showcase (Images & Graphics) */}
              <div className="my-4">
                {/* TIER 2: SMARTWATCH IMAGE SHOWCASE */}
                {isTier2 && (
                  <div className="relative mx-auto my-2 flex flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-50/90 via-blue-50/40 to-slate-100/60 p-4 border border-indigo-100/90 dark:from-[#1e2338] dark:via-[#171b2a] dark:to-[#141824] dark:border-indigo-900/50 shadow-inner group">
                    <div className="absolute inset-0 bg-indigo-500/10 rounded-2xl blur-xl pointer-events-none" />
                    <div className="relative w-36 h-36 sm:w-40 sm:h-40 transition-transform duration-300 group-hover:scale-105">
                      <Image
                        src="/images/smartwatch.png"
                        alt="Smartwatch Reward"
                        fill
                        className="object-contain drop-shadow-2xl"
                        priority
                      />
                    </div>
                    <div className="relative mt-2 inline-flex items-center gap-1.5 rounded-full bg-indigo-600 text-white px-3 py-0.5 text-xs font-black shadow-sm">
                      <span>⌚</span>
                      <span>Smartwatch Worth ₹2,500</span>
                      <span>🎁</span>
                    </div>
                  </div>
                )}

                {/* TIER 3: COMBO SHOWCASE (SMARTWATCH + CASH 5000) */}
                {isTier3 && (
                  <div className="relative mx-auto my-2 flex flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-purple-50/90 via-pink-50/40 to-amber-50/50 p-4 border border-purple-200/80 dark:from-[#251b36] dark:via-[#1d162a] dark:to-[#181422] dark:border-purple-800/50 shadow-inner group">
                    <div className="absolute inset-0 bg-purple-500/10 rounded-2xl blur-xl pointer-events-none" />
                    <div className="relative flex items-center justify-center gap-2">
                      <div className="relative w-28 h-28 sm:w-32 sm:h-32 transition-transform duration-300 group-hover:scale-105">
                        <Image
                          src="/images/smartwatch.png"
                          alt="Smartwatch Reward"
                          fill
                          className="object-contain drop-shadow-xl"
                        />
                      </div>
                      <div className="flex flex-col items-center justify-center p-2.5 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 text-white shadow-lg border border-emerald-300">
                        <span className="text-2xl">💰</span>
                        <span className="text-xs font-bold uppercase tracking-wider text-emerald-100">Plus</span>
                        <span className="text-base sm:text-lg font-black tracking-tight">₹5,000</span>
                        <span className="text-[10px] font-bold text-emerald-100 uppercase">Cash</span>
                      </div>
                    </div>
                    <div className="relative mt-2 inline-flex items-center gap-1.5 rounded-full bg-gradient-to-r from-purple-700 to-pink-600 text-white px-3.5 py-0.5 text-xs font-black shadow-sm">
                      <span>👑</span>
                      <span>Smartwatch + ₹5,000 Cash!</span>
                      <span>💎</span>
                    </div>
                  </div>
                )}

                {/* TIER 1: CASH REWARD GRAPHIC */}
                {isTier1 && (
                  <div className="relative mx-auto my-2 flex flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-50/80 via-teal-50/40 to-amber-50/40 p-4 border border-emerald-100/90 dark:from-[#132822] dark:via-[#10201c] dark:to-[#121c1a] dark:border-emerald-800/50 shadow-inner group">
                    <div className="flex items-center justify-center w-24 h-24 rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-600 text-white shadow-xl shadow-emerald-500/20 transition-transform duration-300 group-hover:scale-105">
                      <div className="flex flex-col items-center">
                        <span className="text-3xl">💰</span>
                        <span className="text-xs font-black uppercase tracking-wider">Cash</span>
                      </div>
                    </div>
                    <div className="relative mt-3 inline-flex items-center gap-1.5 rounded-full bg-emerald-600 text-white px-3 py-0.5 text-xs font-black shadow-sm">
                      <span>💵</span>
                      <span>₹500 Cash Transfer</span>
                      <span>✨</span>
                    </div>
                  </div>
                )}

                {/* Title & Rewards Description with Big Clear Fonts */}
                <div className="mt-3 space-y-2">
                  <h3 className="text-lg sm:text-xl font-black text-slate-900 dark:text-white flex items-center gap-1.5">
                    {isTier3 && <span>👑</span>}
                    {isTier2 && <span>⌚</span>}
                    {isTier1 && <span>🪙</span>}
                    <span>{m.title}</span>
                  </h3>

                  <div className="space-y-1.5">
                    {m.maxCashAmount > 0 && (
                      <div className="flex items-center gap-2 text-sm sm:text-base font-extrabold text-emerald-700 dark:text-emerald-400">
                        <span className="text-lg">💵</span>
                        <span>Cash reward up to ₹{m.maxCashAmount.toLocaleString('en-IN')}</span>
                      </div>
                    )}
                    {m.giftDescription && (
                      <div className="flex items-center gap-2 text-sm sm:text-base font-extrabold text-amber-800 dark:text-amber-400">
                        <span className="text-lg">⌚</span>
                        <span>{m.giftDescription}</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Progress Bar within card */}
              <div className="space-y-2 mt-2 pt-3 border-t border-slate-100 dark:border-slate-800">
                <div className="flex justify-between items-center text-xs sm:text-sm font-bold">
                  <span className="text-slate-600 dark:text-slate-400 flex items-center gap-1">
                    <span>Progress:</span>
                    <span className="text-slate-900 dark:text-white">
                      {Math.min(totalQualifiedCount, m.requiredReferrals)} of {m.requiredReferrals}
                    </span>
                  </span>
                  <span className="font-extrabold text-amber-600 dark:text-amber-400">
                    {progressTowardThis}%
                  </span>
                </div>
                <div className="h-3 w-full overflow-hidden rounded-full bg-slate-200/80 dark:bg-slate-800 shadow-inner">
                  <div
                    className={`h-full transition-all duration-700 rounded-full ${
                      isUnlocked
                        ? 'bg-gradient-to-r from-emerald-500 to-teal-400 shadow-md shadow-emerald-500/50'
                        : 'bg-gradient-to-r from-amber-500 to-orange-500 shadow-md shadow-amber-500/30'
                    }`}
                    style={{ width: `${progressTowardThis}%` }}
                  />
                </div>
              </div>

              {/* Action / Claim CTA */}
              <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800/80">
                {isClaimed ? (
                  <div className="flex items-center justify-between rounded-xl bg-slate-100 dark:bg-slate-800/80 p-2.5 px-3.5 text-xs sm:text-sm font-bold">
                    <span className="text-slate-600 dark:text-slate-400">Status:</span>
                    <span className="inline-flex items-center gap-1.5 font-black text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="h-4 w-4" />
                      {m.claimStatus || 'Claim Submitted'}
                    </span>
                  </div>
                ) : isUnlocked ? (
                  <Button
                    onClick={() => onOpenClaimModal(m)}
                    className="w-full bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-black text-sm py-2.5 shadow-lg shadow-emerald-600/25 transition-all transform hover:-translate-y-0.5 cursor-pointer"
                    size="sm"
                  >
                    <Gift className="mr-2 h-4 w-4" />
                    Claim This Reward 🎉
                  </Button>
                ) : (
                  <div className="flex items-center justify-center gap-1.5 rounded-xl bg-slate-100/80 dark:bg-slate-800/50 py-2.5 text-xs sm:text-sm font-bold text-slate-500 dark:text-slate-400">
                    <span>🎯</span>
                    <span>
                      {m.requiredReferrals - totalQualifiedCount} more student(s) to unlock
                    </span>
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
