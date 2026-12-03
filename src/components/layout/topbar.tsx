"use client";

import { useTransition, useState, useRef, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { LogOut, User, Moon, Sun, Menu, ChevronDown } from "lucide-react";
import Image from "next/image";
import { logout } from "@/actions/auth/logout";
import type { Role } from "@/lib/enums";
import { NotificationBell } from "@/components/notifications/NotificationBell";
import { useTheme } from "@/components/theme-provider";

export function Topbar({
  userName,
  userEmail,
  roleLabel,
  role,
  onMenuClick,
}: {
  userName: string;
  userEmail: string;
  roleLabel: string;
  role: Role;
  onMenuClick?: () => void;
}) {
  const [isPending, startTransition] = useTransition();
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const { theme, toggleTheme } = useTheme();

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsDropdownOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const initials = userName
    .split(" ")
    .map((n) => n[0])
    .join("")
    .substring(0, 2)
    .toUpperCase();

  return (
    <header className="relative overflow-hidden sticky top-0 z-30 flex h-[76px] items-center justify-between px-6">
      {/* Decorative Chess Header Banner */}
<div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
  <div className="absolute inset-0 bg-gradient-to-r from-[#23140b] via-[#2b180d] to-[#1a0f08]" />
  <svg className="absolute inset-0 h-full w-full" viewBox="0 0 1440 64" preserveAspectRatio="none">
    <defs>
      <linearGradient id="goldSweep" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stopColor="#9c6b25" stopOpacity="0.2" />
        <stop offset="45%" stopColor="#f3c669" stopOpacity="0.95" />
        <stop offset="75%" stopColor="#c88d32" stopOpacity="0.85" />
        <stop offset="100%" stopColor="#5e3d14" stopOpacity="0.2" />
      </linearGradient>
      <pattern id="chessBoard" width="44" height="32" patternUnits="userSpaceOnUse" patternTransform="skewX(-28)">
        <rect width="22" height="16" fill="#d49b42" fillOpacity="0.14" />
        <rect x="22" y="16" width="22" height="16" fill="#d49b42" fillOpacity="0.14" />
        <rect x="22" width="22" height="16" fill="#0f0804" fillOpacity="0.35" />
        <rect y="16" width="22" height="16" fill="#0f0804" fillOpacity="0.35" />
      </pattern>
    </defs>
    <path d="M520,64 C740,62 860,6 1060,0 L1440,0 L1440,64 Z" fill="url(#chessBoard)" />
    <path d="M500,64 C730,64 855,4 1065,0 L1095,0 C880,8 755,64 535,64 Z" fill="url(#goldSweep)" />
  </svg>
  <svg className="absolute right-44 bottom-0 h-15 w-12 text-[#eab656] drop-shadow-[0_2px_8px_rgba(234,182,86,0.45)]" viewBox="0 0 64 80" fill="currentColor">
    <path d="M29 4h6v5h5v5h-5v4c4 1 7 4 7 8 0 3-2 6-4 7l3 25h5v6H18v-6h5l3-25c-2-1-4-4-4-7 0-4 3-7 7-8v-4h-5V9h5V4zm-13 64h32v5H16v-5z" />
  </svg>
</div>
      {/* Left — hamburger (mobile only) */}
      <div className="flex items-center gap-3 lg:hidden">
        <button
          onClick={onMenuClick}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-[#f8efe2] hover:bg-white/10 transition-colors"
          aria-label="Open sidebar"
        >
          <Menu className="h-5 w-5" />
        </button>
      </div>

      <div className="flex min-w-0 flex-1 items-center gap-4">
        <Image src="/image.png" alt="SMC — Let's Chessmate" width={160} height={44} className="h-10 w-auto shrink-0 object-contain brightness-0 invert" priority />
        <div className="hidden h-9 w-px bg-[#d9a73f] sm:block" />
        <p className="hidden truncate font-serif text-lg font-semibold tracking-wide text-[#fff8ed] sm:block">Strategic Mind Chess Pvt Ltd</p>
      </div>

      {/* Mobile menu */}
      <div className="lg:hidden" />

      {/* Right actions */}
      <div className="flex items-center gap-2 relative" ref={dropdownRef}>
       {/* Notification Bell */}
        <NotificationBell />

        {/* Initials + Chevron dropdown trigger */}
        <button
          type="button"
          onClick={() => setIsDropdownOpen(!isDropdownOpen)}
          className="ml-2 flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm font-medium text-[#f3ece1] hover:bg-white/10 transition"
        >
          <span>{initials}</span>
          <ChevronDown className="h-4 w-4 text-[#ead9c1]" />
        </button>
        {/* Dropdown menu */}
        {isDropdownOpen && (
          <div className="absolute right-0 top-11 mt-1 w-56 origin-top-right rounded-xl bg-white py-1 shadow-xl ring-1 ring-black/5 focus:outline-none z-50 dark:bg-[#1a1f2e] dark:ring-[#2a3040]">
            <div className="px-4 py-3 border-b border-slate-100 dark:border-[#2a3040]">
              <p className="text-sm font-semibold text-slate-900 truncate dark:text-slate-100">{userName}</p>
              <p className="text-xs text-slate-500 truncate dark:text-slate-400">{userEmail}</p>
            </div>

            <Link
              href="/account/profile"
              onClick={() => setIsDropdownOpen(false)}
              className="flex w-full items-center px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-[#242938] dark:hover:text-white"
            >
              <User className="mr-2 h-4 w-4" />
              Profile Management
            </Link>

            <Link
              href="/account/change-password"
              onClick={() => setIsDropdownOpen(false)}
              className="flex w-full items-center px-4 py-2 text-sm text-slate-700 hover:bg-slate-50 hover:text-slate-900 border-b border-slate-100 pb-3 mb-1 dark:text-slate-300 dark:hover:bg-[#242938] dark:hover:text-white dark:border-[#2a3040]"
            >
              <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mr-2 h-4 w-4"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
              Change password
            </Link>

            <button
              disabled={isPending}
              onClick={() => {
                setIsDropdownOpen(false);
                if (typeof window !== "undefined") {
                  sessionStorage.clear();
                }
                startTransition(() => logout());
              }}
              className="flex w-full items-center px-4 py-2 text-sm text-red-600 hover:bg-red-50 hover:text-red-700 text-left dark:text-red-400 dark:hover:bg-red-900/20"
            >
              <LogOut className="mr-2 h-4 w-4" />
              Sign out
            </button>
          </div>
        )}
      </div>
    </header>
  );
}
