import { requireRole } from "@/lib/dal";
import { Role } from "@/lib/enums";
import { MasterclassForm } from "@/components/student/masterclass-form";
import { GraduationCap } from "lucide-react";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Book a Masterclass · Strategic Mind Chess",
};

export default async function BookMasterclassPage() {
  const user = await requireRole([Role.STUDENT]);

  return (
    <div className="space-y-6 pb-10">
      <div className="flex items-start gap-4">
        <div className="w-12 h-12 rounded-2xl bg-amber-50 dark:bg-amber-500/20 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center shrink-0">
          <GraduationCap className="w-6 h-6 text-amber-600 dark:text-amber-400" />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-slate-900 dark:text-white">
            Book a Masterclass
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            A focused 55-minute session with a Strategic Mind Chess coach. Share your details and
            preferred topic — we&apos;ll follow up to schedule a slot.
          </p>
        </div>
      </div>

      <div className="rounded-2xl bg-white dark:bg-[#241910]/50 border border-slate-200 dark:border-slate-800 p-6 md:p-8">
        <MasterclassForm
          defaults={{
            fullName: user.name,
            email: user.email,
            contactNumber: user.phone ?? undefined,
          }}
        />
      </div>
    </div>
  );
}
