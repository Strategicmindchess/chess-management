"use client";

import { Fragment, useState, useTransition } from "react";
import { format } from "date-fns";
import { Loader2 } from "lucide-react";
import { Select } from "@/components/ui/select";
import { buttonVariants } from "@/components/ui/button";

type Variant = "demo" | "masterclass";

interface BookingRow {
  id: string;
  fullName: string;
  chessLevel: string;
  chessComRating: number | null;
  fideRating: number | null;
  dateOfBirth: string | Date;
  city: string;
  contactNumber: string;
  whatsappNumber: string;
  email: string;
  preferredTopic?: string | null;
  status: string;
  adminNote: string | null;
  createdAt: string | Date;
  user: { name: string; email: string };
}

interface Props {
  variant: Variant;
  bookings: BookingRow[];
  updateStatus: (input: {
    bookingId: string;
    status: string;
    adminNote?: string | null;
  }) => Promise<{ success: boolean; error?: string }>;
}

const STATUS_OPTIONS = [
  "PENDING",
  "CONTACTED",
  "SCHEDULED",
  "COMPLETED",
  "CANCELLED",
] as const;

const STATUS_COLORS: Record<string, string> = {
  PENDING:
    "bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300 border-amber-200 dark:border-amber-500/30",
  CONTACTED:
    "bg-blue-100 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300 border-blue-200 dark:border-blue-500/30",
  SCHEDULED:
    "bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300 border-indigo-200 dark:border-indigo-500/30",
  COMPLETED:
    "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300 border-emerald-200 dark:border-emerald-500/30",
  CANCELLED:
    "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300 border-rose-200 dark:border-rose-500/30",
};

export function BookingsTable({ variant, bookings, updateStatus }: Props) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  if (bookings.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-slate-500 dark:text-slate-400">
        No {variant === "demo" ? "demo" : "masterclass"} bookings yet.
      </div>
    );
  }

  function handleStatus(bookingId: string, status: string, adminNote?: string | null) {
    setPendingId(bookingId);
    startTransition(async () => {
      await updateStatus({ bookingId, status, adminNote });
      setPendingId(null);
    });
  }

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800">
            <tr className="text-left">
              <th className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-300">Name</th>
              <th className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-300">Level</th>
              <th className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-300">Contact</th>
              <th className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-300">Submitted</th>
              <th className="px-4 py-3 font-semibold text-slate-700 dark:text-slate-300">Status</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {bookings.map((b) => {
              const isOpen = expanded === b.id;
              return (
                <Fragment key={b.id}>
                  <tr className="border-b border-slate-100 dark:border-slate-800/80 hover:bg-slate-50/60 dark:hover:bg-slate-900/40">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900 dark:text-white">
                        {b.fullName}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        Account: {b.user.name}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {b.chessLevel}
                    </td>
                    <td className="px-4 py-3">
                      <div className="text-slate-700 dark:text-slate-300">{b.contactNumber}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        WA: {b.whatsappNumber}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                      {format(new Date(b.createdAt), "d MMM yyyy, p")}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-full text-[11px] font-semibold border ${STATUS_COLORS[b.status]}`}
                      >
                        {b.status}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setExpanded(isOpen ? null : b.id)}
                        className={buttonVariants({ variant: "secondary", size: "sm" })}
                      >
                        {isOpen ? "Close" : "Details"}
                      </button>
                    </td>
                  </tr>

                  {isOpen && (
                    <tr className="bg-slate-50/70 dark:bg-slate-900/30">
                      <td colSpan={6} className="px-4 py-4">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
                          <Detail label="Email" value={b.email} />
                          <Detail
                            label="Date of Birth"
                            value={format(new Date(b.dateOfBirth), "d MMM yyyy")}
                          />
                          <Detail label="City" value={b.city} />
                          <Detail
                            label="Chess.com Rating"
                            value={b.chessComRating ?? "—"}
                          />
                          <Detail label="FIDE Rating" value={b.fideRating ?? "—"} />
                          {variant === "masterclass" && (
                            <Detail
                              label="Preferred Topic"
                              value={b.preferredTopic || "—"}
                            />
                          )}
                        </div>

                        <div className="mt-4 flex items-center gap-3">
                          <label className="text-xs font-semibold text-slate-600 dark:text-slate-400 uppercase tracking-wider">
                            Update status:
                          </label>
                          <Select
                            className="max-w-[200px]"
                            defaultValue={b.status}
                            onChange={(e) => handleStatus(b.id, e.target.value, b.adminNote)}
                            disabled={pendingId === b.id}
                          >
                            {STATUS_OPTIONS.map((s) => (
                              <option key={s} value={s}>
                                {s}
                              </option>
                            ))}
                          </Select>
                          {pendingId === b.id && (
                            <Loader2 className="w-4 h-4 animate-spin text-brand-600" />
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function Detail({ label, value }: { label: string; value: string | number }) {
  return (
    <div>
      <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
        {label}
      </div>
      <div className="text-slate-800 dark:text-slate-200 mt-0.5 break-words">{value}</div>
    </div>
  );
}
