"use client";

import { useState } from "react";
import { ArrowRight, Loader2, MessageSquarePlus } from "lucide-react";
import { TeacherFeedbackManager } from "@/components/leaderboard/TeacherFeedbackManager";
import { invalidateTeacherLeaderboard, useTeacherLeaderboard } from "@/hooks/use-teacher-leaderboard";

/** Coach dashboard: opens this month's student feedback right here. The students are loaded only when it is opened. */
export function StudentFeedbackCard() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="smc-card group flex cursor-pointer flex-col justify-between !rounded-2xl p-5 text-left transition hover:-translate-y-0.5" data-testid="student-feedback">
        <span className="block">
          <span className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[#fbe8c4] text-[#a87412]">
            <MessageSquarePlus className="h-5 w-5" />
          </span>
          <span role="heading" aria-level={3} className="smc-serif block text-[17px] font-bold text-[#1a1714]">Student Feedback</span>
          <span className="mt-1 block text-[14px] text-[#4a4038]">Give this month&apos;s marks to your students</span>
        </span>
        <span className="mt-4 flex h-9 w-9 items-center justify-center self-end rounded-full bg-[#fbe8c4] text-[#a87412] transition group-hover:bg-[#e0a43a] group-hover:text-white">
          <ArrowRight className="h-4 w-4" />
        </span>
      </button>
      {open && <FeedbackDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function FeedbackDialog({ onClose }: { onClose: () => void }) {
  const { data, error } = useTeacherLeaderboard("MONTHLY");
  if (!data) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40" onClick={onClose}>
        <span className="flex items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-semibold text-[#1a1714]" role="status">
          {error ? "Could not load your students. Please try again." : <><Loader2 className="h-4 w-4 animate-spin" /> Loading your students…</>}
        </span>
      </div>
    );
  }
  return (
    <TeacherFeedbackManager
      students={data.myStudents}
      periodType="MONTHLY"
      periodStart={data.periodStart}
      existingFeedbacks={data.feedbackMap}
      onClose={() => {
        onClose();
        void invalidateTeacherLeaderboard("MONTHLY");
      }}
    />
  );
}
