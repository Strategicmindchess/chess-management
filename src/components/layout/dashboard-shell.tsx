"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";
import { NavigationProgress } from "./navigation-progress";
import { PsychologyCoach } from "./psychology-coach";
import { UpcomingTournamentBar } from "@/components/tournaments/upcoming-bar";
import type { Role } from "@/lib/enums";

// `role` is a plain string, not the rendered nav items (which reference icon
// components). Sidebar/Topbar are Client Components that resolve the actual
// nav items — including their icons — from `NAV_ITEMS` themselves, since
// React component references cannot be passed as props from a Server
// Component to a Client Component.
export function DashboardShell({
  role,
  roleLabel,
  userName,
  userEmail,
  hasBatch = true,
  children,
}: {
  role: Role;
  roleLabel: string;
  userName: string;
  userEmail: string;
  /** For STUDENT: whether the user is enrolled in any batch. Drives member-vs-student nav. */
  hasBatch?: boolean;
  children: ReactNode;
}) {
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[#faf5ef] dark:bg-[#1d140f]">
      <PsychologyCoach />
      {/* Global page-transition progress bar */}
      <NavigationProgress />
      <div className="flex min-h-screen min-w-0 flex-col relative">
        {/* Global ambient background glow for all pages */}
        <div className="fixed top-[-10%] left-[10%] w-[800px] h-[800px] bg-amber-600/10 rounded-full blur-[150px] pointer-events-none -z-10 mix-blend-screen hidden dark:block" />
        <div className="fixed bottom-[-10%] right-[10%] w-[700px] h-[700px] bg-orange-900/10 rounded-full blur-[150px] pointer-events-none -z-10 mix-blend-screen hidden dark:block" />

        <Topbar
          userName={userName}
          userEmail={userEmail}
          roleLabel={roleLabel}
          role={role}
          onMenuClick={() => setMobileSidebarOpen(true)}
        />
       <div className="flex min-h-[calc(100vh-88px)] min-w-0 flex-1">
          <Sidebar
            role={role}
            roleLabel={roleLabel}
            hasBatch={hasBatch}
            mobileOpen={mobileSidebarOpen}
            onClose={() => setMobileSidebarOpen(false)}
          />
          <main className="min-w-0 flex-1 px-5 py-7 sm:px-6 lg:px-5 dark:text-slate-200 z-0">
            {/* The next SMC tournament, floating at the top for students and coaches. */}
            {(role === "STUDENT" || role === "TEACHER") && <UpcomingTournamentBar base={role === "STUDENT" ? "/student" : "/teacher"} />}
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
