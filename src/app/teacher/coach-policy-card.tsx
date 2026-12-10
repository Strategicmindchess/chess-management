"use client";

import { AcademyDocumentCard } from "@/components/academy-document-card";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { ShieldAlert, ArrowRight, FileText } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";

// ── Shared policy content ─────────────────────────────────────────────────────
export function PolicyContent() {
  return (
    <div className="space-y-4 pb-4">
      <AcademyDocumentCard title="Coach Compliance & Penalty Policy" description="Read the latest official SMC coach policy, including compliance rules and penalties." document="coach-policy" />
      <AcademyDocumentCard title="Holiday Policy 2027" description="View the official SMC holiday policy for 2027." document="holiday-policy" />
    </div>
  );
}

// ── Card variant (dashboard widget with dialog) ───────────────────────────────
export function CoachPolicyCard() {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <div className="group relative rounded-2xl bg-white dark:bg-[#241910]/80 backdrop-blur-xl border border-blue-200/80 dark:border-blue-500/20 p-5 overflow-hidden hover:border-blue-400 dark:hover:border-blue-500/50 transition-colors shadow-xs dark:shadow-[0_4px_20px_rgba(0,0,0,0.3)]">
      <div className="absolute top-0 right-0 w-32 h-32 bg-blue-500/10 rounded-full blur-[30px] -mr-10 -mt-10 pointer-events-none" />
      <div className="flex items-center justify-between mb-4">
        <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-500/20 flex items-center justify-center border border-blue-200/60 dark:border-blue-500/30">
          <ShieldAlert className="w-5 h-5 text-blue-600 dark:text-blue-400" />
        </div>
      </div>
      <p className="text-sm text-slate-600 dark:text-slate-400 font-medium mb-1">Compliance &amp; Penalties</p>
      <Button
        size="sm"
        className="mt-2 bg-blue-50 hover:bg-blue-100 border border-blue-200 text-blue-700 dark:bg-blue-500/20 dark:hover:bg-blue-500/30 dark:border-blue-500/30 dark:text-blue-400 dark:hover:text-blue-300 cursor-pointer font-medium"
        onClick={() => setIsOpen(true)}
      >
        <FileText className="w-4 h-4 mr-2" />
        View Policy
        <ArrowRight className="w-4 h-4 ml-2" />
      </Button>

      <Dialog
        open={isOpen}
        onClose={() => setIsOpen(false)}
        title="Compliance & Penalty Policy"
        description="Please read the following rules and regulations carefully."
        className="sm:max-w-xl md:max-w-2xl bg-white dark:bg-[#161c28]"
      >
        <PolicyContent />
      </Dialog>
    </div>
  );
}
