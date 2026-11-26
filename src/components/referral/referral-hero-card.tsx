'use client';

import { useState, useEffect } from 'react';
import { Copy, Check, Share2, MessageCircle, Gift, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface ReferralHeroCardProps {
  referralCode: string;
  shareableUrl: string;
}

export function ReferralHeroCard({ referralCode, shareableUrl }: ReferralHeroCardProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [effectiveUrl, setEffectiveUrl] = useState(shareableUrl);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setEffectiveUrl(`${window.location.origin}/signup?ref=${referralCode}`);
    }
  }, [referralCode]);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(referralCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch (err) {
      console.error('Failed to copy code:', err);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(effectiveUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch (err) {
      console.error('Failed to copy link:', err);
    }
  };

  const shareText = `♟ Join Strategic Mind Chess with my referral code ${referralCode}! Get world-class coaching & tournaments. Register here: ${effectiveUrl}`;

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: 'Join Strategic Mind Chess',
          text: shareText,
          url: effectiveUrl,
        });
      } catch {
        // User cancelled share
      }
    } else {
      handleCopyLink();
    }
  };

  const handleWhatsAppShare = () => {
    const waUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(shareText)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  return (
    <div className="relative overflow-visible rounded-3xl border-2 border-amber-300/80 bg-gradient-to-br from-amber-50 via-white to-orange-50/50 p-6 sm:p-8 shadow-md dark:border-amber-700/60 dark:from-[#1e1b18] dark:via-[#161413] dark:to-[#1a1512]">
      {/* Floating Top Header Pill */}
      <div className="absolute -top-4 left-6 sm:left-8 inline-flex items-center gap-2 rounded-full border border-amber-300 bg-gradient-to-r from-amber-400 via-orange-400 to-amber-500 px-4 py-1 text-xs sm:text-sm font-black uppercase tracking-wider text-amber-950 shadow-md">
        <span>🎁</span>
        <span>SMC VIP REWARDS PROGRAM</span>
        <span>💸</span>
      </div>

      {/* Background chess accent glow */}
      <div className="pointer-events-none absolute -right-10 -top-10 h-52 w-52 rounded-full bg-amber-400/15 blur-3xl" />
      <div className="pointer-events-none absolute -left-10 -bottom-10 h-52 w-52 rounded-full bg-orange-500/10 blur-3xl" />

      <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between pt-1">
        {/* Left: Headline & Description */}
        <div className="max-w-2xl space-y-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-amber-300/90 bg-amber-100/90 px-3.5 py-1 text-xs sm:text-sm font-black text-amber-950 dark:border-amber-800 dark:bg-amber-950/70 dark:text-amber-300 shadow-xs">
            <Gift className="h-4 w-4 text-amber-700 dark:text-amber-400" />
            <span>Invite Chessmates • Win Cash & Smartwatches</span>
            <Sparkles className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
          </div>

          <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight text-slate-900 dark:text-white flex items-center gap-2.5">
            <span>Earn with SMC</span>
            <span className="text-2xl sm:text-3xl">💰⌚</span>
          </h1>

          <p className="text-sm sm:text-base font-medium leading-relaxed text-slate-700 dark:text-slate-300">
            Invite fellow chess enthusiasts to join Strategic Mind Chess. Unlock lucrative cash rewards and premium smartwatches as your friends join active batches and start training!
          </p>
        </div>

        {/* Right: Code & Sharing CTAs */}
        <div className="flex flex-col gap-3 sm:flex-row lg:flex-col lg:items-end">
          {/* Permanent Code Card */}
          <div className="flex items-center gap-3 rounded-2xl border-2 border-amber-300 bg-white/95 p-3 shadow-md backdrop-blur-sm dark:border-amber-600/70 dark:bg-slate-900/95">
            <div className="px-3 text-left">
              <span className="block text-xs font-bold tracking-wider text-slate-500 dark:text-slate-400 uppercase">
                Your Referral Code 🔑
              </span>
              <span className="font-mono text-xl sm:text-2xl font-black tracking-widest text-[#A94D0B] dark:text-amber-400">
                {referralCode}
              </span>
            </div>
            <button
              onClick={handleCopyCode}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-amber-200 bg-amber-50 text-amber-800 transition-all hover:bg-amber-100 dark:border-slate-700 dark:bg-slate-800 dark:text-amber-400 dark:hover:bg-slate-700 cursor-pointer shadow-xs"
              title="Copy Referral Code"
            >
              {copiedCode ? <Check className="h-5 w-5 text-emerald-600" /> : <Copy className="h-5 w-5" />}
            </button>
          </div>

          {/* Share Buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              onClick={handleCopyLink}
              variant="secondary"
              size="md"
              className="border-slate-300 bg-white font-bold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 shadow-xs"
            >
              {copiedLink ? (
                <>
                  <Check className="mr-2 h-4 w-4 text-emerald-600" />
                  Link Copied!
                </>
              ) : (
                <>
                  <Copy className="mr-2 h-4 w-4 text-slate-500" />
                  Copy Link
                </>
              )}
            </Button>

            <Button
              onClick={handleWhatsAppShare}
              size="md"
              className="bg-emerald-600 font-black text-white hover:bg-emerald-700 dark:bg-emerald-600 dark:hover:bg-emerald-700 shadow-sm cursor-pointer"
            >
              <MessageCircle className="mr-2 h-4 w-4" />
              WhatsApp
            </Button>

            <Button
              onClick={handleNativeShare}
              variant="gradient"
              size="md"
              className="font-black shadow-sm cursor-pointer"
            >
              <Share2 className="mr-2 h-4 w-4" />
              Share
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
