import { AcademyDocumentCard } from "@/components/academy-document-card";
import Link from "next/link";
import { ArrowRight, CalendarDays, GraduationCap, Gift, Sparkles } from "lucide-react";
import { format } from "date-fns";

interface Props {
  firstName: string;
}

/**
 * Restricted dashboard shown to signed-up users who are not yet enrolled
 * in any batch. Hides Classes, Assignments, and Chocolate Challenge.
 * Surfaces Book Demo, Book Masterclass, and Earn with SMC actions.
 */
export function MemberDashboard({ firstName }: Props) {
  const actions = [
    {
      title: "Book Your Demo Class",
      description:
        "Try a free session with one of our coaches. Share your details and we'll contact you with a slot.",
      href: "/student/demo-class",
      icon: CalendarDays,
      iconBg:
        "bg-blue-50 border-blue-200 dark:bg-blue-500/20 dark:border-blue-500/30",
      iconColor: "text-blue-600 dark:text-blue-400",
      cardBorder: "border-blue-200/90 dark:border-blue-400/40",
      hover: "hover:border-blue-400 dark:hover:border-blue-400",
      tag: "Recommended",
      tagColor: "text-blue-700 dark:text-blue-300",
    },
    {
      title: "Book a Masterclass",
      description:
        "A focused 55-minute masterclass on a topic of your choice with a Strategic Mind Chess coach.",
      href: "/student/masterclass",
      icon: GraduationCap,
      iconBg:
        "bg-amber-50 border-amber-200 dark:bg-amber-500/20 dark:border-amber-500/30",
      iconColor: "text-amber-600 dark:text-amber-400",
      cardBorder: "border-amber-200/90 dark:border-amber-400/40",
      hover: "hover:border-amber-400 dark:hover:border-amber-400",
      tag: "55 min",
      tagColor: "text-amber-700 dark:text-amber-300",
    },
    {
      title: "Earn with SMC",
      description:
        "Invite your chessmates to Strategic Mind Chess and earn milestone cash rewards and smartwatches.",
      href: "/student/earn",
      icon: Gift,
      iconBg:
        "bg-emerald-50 border-emerald-200 dark:bg-emerald-500/20 dark:border-emerald-500/30",
      iconColor: "text-emerald-600 dark:text-emerald-400",
      cardBorder: "border-emerald-200/90 dark:border-emerald-400/40",
      hover: "hover:border-emerald-400 dark:hover:border-emerald-400",
      tag: "Rewards",
      tagColor: "text-emerald-700 dark:text-emerald-300",
    },
  ];

  return (
    <div className="space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 mb-6">
        <div>
          <span className="inline-block px-3 py-1 bg-brand-50 dark:bg-brand-500/20 border border-brand-200 dark:border-brand-500/30 text-brand-700 dark:text-brand-300 text-xs font-bold tracking-widest uppercase rounded-full mb-3 shadow-xs">
            Welcome to SMC
          </span>
          <h1 className="text-3xl md:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
            Hi,{" "}
            <span className="bg-gradient-to-r from-brand-600 via-indigo-600 to-amber-600 dark:from-brand-300 dark:via-brand-400 dark:to-orange-400 bg-clip-text text-transparent font-extrabold">
              {firstName}!
            </span>{" "}
            👋
          </h1>
          <p className="text-slate-600 dark:text-slate-400 mt-2 text-sm md:text-base max-w-2xl">
            You&apos;re one step away from starting your chess journey. Book a free demo class
            or a masterclass below — once you&apos;re enrolled in a batch, your full student
            dashboard will unlock automatically.
          </p>
        </div>
        <div className="text-right hidden md:block">
          <p className="text-slate-700 dark:text-slate-300 font-semibold">
            {format(new Date(), "EEE, d MMM yyyy")}
          </p>
          <p className="text-slate-500 text-sm">Your chess journey starts here.</p>
        </div>
      </div>

      {/* Info banner */}
      <div className="rounded-2xl border border-brand-200/70 dark:border-brand-500/30 bg-gradient-to-br from-brand-50/60 to-indigo-50/60 dark:from-brand-500/10 dark:to-indigo-500/10 p-5 flex items-start gap-3">
        <div className="w-10 h-10 rounded-xl bg-white dark:bg-brand-500/20 flex items-center justify-center shrink-0 shadow-xs">
          <Sparkles className="w-5 h-5 text-brand-600 dark:text-brand-400" />
        </div>
        <div className="text-sm text-slate-700 dark:text-slate-300">
          <strong className="text-slate-900 dark:text-white">What&apos;s next?</strong> Book your
          free demo class to meet a coach and understand how our coaching works. Once our team
          enrolls you in a batch, you&apos;ll see your classes, assignments, leaderboard and
          chocolate challenge right here.
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <AcademyDocumentCard title="SMC Chess Level Assessment" description="View or download the chess level assessment before your demo or masterclass." document="level-assessment" />
        <AcademyDocumentCard title="Holiday Policy 2027" description="Check the academy's official holiday policy for 2027." document="holiday-policy" />
      </div>

      {/* Action cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {actions.map((a) => {
          const Icon = a.icon;
          return (
            <Link
              key={a.href}
              href={a.href}
              className={`group relative overflow-hidden rounded-2xl bg-white dark:bg-[#241910]/60 backdrop-blur-2xl border ${a.cardBorder} p-5 transition-all duration-300 hover:-translate-y-1 ${a.hover} shadow-xs hover:shadow-md flex flex-col justify-between min-h-[200px]`}
            >
              <div className="flex items-center gap-3 mb-3">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center ${a.iconBg} border shadow-xs`}
                >
                  <Icon className={`w-5 h-5 ${a.iconColor}`} />
                </div>
                <span
                  className={`text-[10px] font-bold tracking-wider uppercase ${a.tagColor}`}
                >
                  {a.tag}
                </span>
                <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 flex items-center justify-center ml-auto group-hover:bg-brand-600 group-hover:text-white transition-colors">
                  <ArrowRight className="w-4 h-4" />
                </div>
              </div>

              <div className="flex-1">
                <h3 className="font-bold text-slate-900 dark:text-white text-lg">
                  {a.title}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                  {a.description}
                </p>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
