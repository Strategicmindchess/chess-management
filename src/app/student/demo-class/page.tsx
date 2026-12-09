import { requireRole } from "@/lib/dal";
import { Role } from "@/lib/enums";
import { DemoClassForm } from "@/components/student/demo-class-form";
import { CalendarDays } from "lucide-react";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Book Your Demo Class · Strategic Mind Chess",
};

export default async function BookDemoClassPage() {
  const user = await requireRole([Role.STUDENT]);

  return (
    <div className="space-y-6 pb-10">
      <div className="flex items-start gap-4">
        <div className="w-12 h-12 rounded-2xl bg-brand-50 dark:bg-brand-500/20 border border-brand-200 dark:border-brand-500/30 flex items-center justify-center shrink-0">
          <CalendarDays className="w-6 h-6 text-brand-600 dark:text-brand-400" />
        </div>
        <div>
          <h1 className="text-2xl md:text-3xl font-bold text-slate-900 dark:text-white">
            Book Your Demo Class
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            Fill in the details below. Our team will contact you to confirm a slot for your
            free demo class with a Strategic Mind Chess coach.
          </p>
        </div>
      </div>

      <div className="rounded-2xl bg-white dark:bg-[#11141c]/50 border border-slate-200 dark:border-slate-800 p-6 md:p-8">
        <DemoClassForm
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
