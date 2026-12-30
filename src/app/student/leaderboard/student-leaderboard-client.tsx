"use client";

import { LeaderboardTable } from '@/components/leaderboard/LeaderboardTable';
import { RewardsPanel } from '@/components/leaderboard/RewardsPanel';
import { RuleBook } from '@/components/leaderboard/RuleBook';
import { RefreshStatusBadge } from '@/components/leaderboard/RefreshStatusBadge';
import { LinkChessAccountForm } from '@/components/leaderboard/LinkChessAccountForm';
import { Trophy, Calendar, Flame, Star, BookOpen, Link2, MessageSquareQuote, Loader2 } from 'lucide-react';
import { shownPoints } from '@/lib/leaderboard-score';
import { useStudentLeaderboard } from '@/hooks/use-student-leaderboard';

export function StudentLeaderboardClient() {
  const { data, isLoading, error } = useStudentLeaderboard();

  if (error) {
    return <div className="text-red-500">Failed to load leaderboard data.</div>;
  }

  if (isLoading || !data) {
    return (
      <div className="flex h-[60vh] items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-brand-500" />
      </div>
    );
  }

  const {
    hasLinkedAccounts,
    chessAccount,
    studentProfile,
    monthlyData,
    weeklyData,
    refreshStatus,
    coachFeedback,
    puzzleSolverAward,
  } = data;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white flex items-center gap-2">
            <Trophy className="w-7 h-7 text-amber-500" />
            Leaderboard
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Compete with fellow students across SMC puzzles and tournaments, Chess.com and Lichess.
          </p>
        </div>

        {/* Refresh button */}
        {hasLinkedAccounts && (
          <RefreshStatusBadge
            lastRefreshedAt={refreshStatus.lastRefreshedAt ? new Date(refreshStatus.lastRefreshedAt) : null}
            isRefreshing={refreshStatus.isRefreshing}
            cooldownMinutes={refreshStatus.cooldownMinutes ?? 30}
            periodType="MONTHLY"
          />
        )}
      </div>

      {/* No account linked warning */}
      {!hasLinkedAccounts && (
        <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/30 rounded-xl p-4 flex items-start gap-3">
          <Link2 className="w-5 h-5 text-amber-600 dark:text-amber-500 flex-shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">Link your chess accounts to participate</p>
            <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">
              Connect your Chess.com and/or Lichess username in &ldquo;My Account&rdquo; tab below to appear on the leaderboard.
            </p>
          </div>
        </div>
      )}

      {/* Puzzle Solver Award Banner */}
      {puzzleSolverAward && (
        <div className="bg-gradient-to-r from-violet-600 to-purple-600 rounded-xl p-4 text-white">
          <div className="flex items-center gap-3">
            <Star className="w-6 h-6 text-yellow-300 flex-shrink-0" />
            <div>
              <p className="text-sm font-bold">⭐ Highest Puzzle Solver This Month</p>
              <p className="text-xs text-white/80 mt-0.5">
                <strong>{puzzleSolverAward.student.user.name}</strong>
                {' '}with {puzzleSolverAward.totalPuzzlesSolved} puzzles solved!
                {' '}Prize: ₹100 Cash Reward 💰
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Main content grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left — Leaderboard */}
        <div className="lg:col-span-2 space-y-6">
          {/* Tab navigation — simple link-based */}
          <div>
            <div className="flex border-b border-slate-200 dark:border-slate-800 mb-4">
              {[
                { label: 'Monthly', icon: Calendar, id: 'monthly' },
                { label: 'Weekly', icon: Flame, id: 'weekly' },
                { label: 'Rule Book', icon: BookOpen, id: 'rules' },
                { label: 'My Account', icon: Link2, id: 'account' },
              ].map((tab) => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    data-tab={tab.id}
                    className="flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-slate-600 dark:text-slate-400 border-b-2 border-transparent hover:text-slate-900 dark:hover:text-white hover:border-brand-500 transition-colors first:pl-0 cursor-pointer"
                  >
                    <Icon className="w-4 h-4" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* Monthly leaderboard */}
            <div id="tab-monthly">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-200 flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-brand-600 dark:text-brand-500" />
                  Monthly Leaderboard
                </h2>
                {monthlyData.calculatedAt && (
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">
                    Calculated: {new Date(monthlyData.calculatedAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })}
                  </span>
                )}
              </div>
              <LeaderboardTable
                entries={monthlyData.entries}
                currentStudentId={studentProfile?.id}
                hideOtherUsernames={true}
              />
            </div>
          </div>

          {/* Rule Book section (always visible below) */}
          <div className="border-t border-slate-100 dark:border-slate-800 pt-6">
            <RuleBook />
          </div>

          {/* Chess Account linking */}
          <div className="border-t border-slate-100 dark:border-slate-800 pt-6">
            <h2 className="text-base font-bold text-slate-800 dark:text-slate-200 flex items-center gap-2 mb-4">
              <Link2 className="w-5 h-5 text-brand-600" />
              My Chess Accounts
            </h2>
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
              <LinkChessAccountForm
                currentChessCom={chessAccount?.chessComUsername}
                currentLichess={chessAccount?.lichessUsername}
              />
            </div>
          </div>
        </div>

        {/* Right — Rewards panel */}
        <div className="space-y-4">
          <RewardsPanel />

          {/* My current score */}
          {studentProfile?.leaderboardEntries[0] && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4">
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200 mb-3">My Current Score</h3>
              <div className="text-center">
                <p className="text-4xl font-black text-brand-600">
                  {shownPoints(studentProfile.leaderboardEntries[0].totalScore)}
                </p>
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">/ 100 points</p>
              </div>
              <div className="mt-3 text-center">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                  Rank #{studentProfile.leaderboardEntries[0].rank ?? '—'}
                </p>
              </div>
            </div>
          )}

          {/* Teacher Feedback Report */}
          {coachFeedback && (
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 shadow-sm">
              <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200 mb-3 flex items-center gap-2">
                <MessageSquareQuote className="w-4 h-4 text-brand-600" />
                Coach Feedback Report
              </h3>
              <div className="space-y-3">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-500 dark:text-slate-400">Coach</span>
                  <span className="font-semibold text-slate-700 dark:text-slate-300">{coachFeedback.coach.user.name}</span>
                </div>
                
                <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500 dark:text-slate-400">Engagement</span>
                    <span className="font-medium text-slate-700 dark:text-slate-300">{coachFeedback.engagement} / 10</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500 dark:text-slate-400">Behaviour</span>
                    <span className="font-medium text-slate-700 dark:text-slate-300">{coachFeedback.behaviour} / 10</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500 dark:text-slate-400">Concept Adoption</span>
                    <span className="font-medium text-slate-700 dark:text-slate-300">{coachFeedback.conceptAdoption} / 10</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500 dark:text-slate-400">Punctuality</span>
                    <span className="font-medium text-slate-700 dark:text-slate-300">{coachFeedback.joiningOnTime} / 10</span>
                  </div>
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-500 dark:text-slate-400">Camera On</span>
                    <span className="font-medium text-slate-700 dark:text-slate-300">{coachFeedback.cameraOn} / 10</span>
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-between items-center text-sm">
                  <span className="font-bold text-slate-700 dark:text-slate-300">Total Score</span>
                  <span className="font-black text-brand-600">
                    {coachFeedback.engagement + coachFeedback.behaviour + coachFeedback.conceptAdoption + coachFeedback.joiningOnTime + coachFeedback.cameraOn} <span className="text-xs text-slate-400 dark:text-slate-500 font-medium">/ 50</span>
                  </span>
                </div>

                {coachFeedback.remarks && (
                  <div className="mt-3 p-3 bg-brand-50 dark:bg-brand-900/20 rounded-lg border border-brand-100 dark:border-brand-800/30">
                    <p className="text-xs text-slate-700 dark:text-slate-300 italic">"{coachFeedback.remarks}"</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

