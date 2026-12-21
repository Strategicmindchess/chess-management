"use client";

import { useState } from "react";
import { MoreVertical } from "lucide-react";
import { Dialog } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { connections, conversions, label } from "@/lib/session-rules";
import { SessionForm } from "./forms";

export interface FollowUpRow {
  id: string;
  note: string;
  createdAt: string;
  author: { name: string };
}

export interface ParticipantRow {
  studentId: string;
  name: string;
  present: boolean | null;
}

/** One "⋮" button that opens every action for a session card in a single tabbed dialog. */
export function SessionActions({
  id,
  version,
  title,
  demo,
  done,
  heldOff,
  canEdit,
  editDefaults,
  canDelete,
  canReview,
  reviewDefaults,
  followUps,
  canMarkAttendance,
  attendanceLabel,
  feedback,
  attendance,
  freeze,
  participants,
}: {
  id: string;
  version: number;
  title: string;
  demo: boolean;
  done: boolean;
  heldOff: boolean;
  canEdit: boolean;
  editDefaults?: {
    title: string;
    when: string;
    duration: number;
    meetingLink: string;
    notes: string;
    fee: number;
    showFee: boolean;
  };
  canDelete: boolean;
  canReview: boolean;
  reviewDefaults?: {
    connection: string;
    headEmail: string;
    conversion: string;
    fee: number;
    showFee: boolean;
  };
  followUps?: FollowUpRow[];
  canMarkAttendance: boolean;
  attendanceLabel?: string;
  feedback?: string;
  attendance?: boolean | null;
  freeze?: boolean;
  participants?: ParticipantRow[];
}) {
  const [open, setOpen] = useState(false);
  const tabs = [
    canEdit && { key: "edit", title: heldOff ? "Reschedule" : "Edit" },
    canReview && { key: "followup", title: "Follow-up" },
    canMarkAttendance && { key: "attendance", title: attendanceLabel ?? "Attendance" },
    canDelete && { key: "delete", title: done ? "Deactivate" : "Delete" },
  ].filter(Boolean) as { key: string; title: string }[];
  const [tab, setTab] = useState(tabs[0]?.key ?? "");
  if (!tabs.length) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Session actions"
        className="rounded-lg border p-2 text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-slate-800"
      >
        <MoreVertical className="h-4 w-4" />
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={title} className="max-w-2xl">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="flex-wrap">
            {tabs.map((t) => (
              <TabsTrigger key={t.key} value={t.key}>
                {t.title}
              </TabsTrigger>
            ))}
          </TabsList>

          {canEdit && editDefaults && (
            <TabsContent
              value="edit"
              className="[&_label]:grid [&_label]:gap-1.5 [&_input]:min-w-0 [&_input]:rounded-lg [&_input]:border [&_input]:p-2 [&_textarea]:rounded-lg [&_textarea]:border [&_textarea]:p-2"
            >
              <SessionForm key={version} action="edit" id={id} version={version}>
                <label>
                  Title
                  <input name="title" required maxLength={120} defaultValue={editDefaults.title} />
                </label>
                <label>
                  Starts (IST)
                  <input name="when" type="datetime-local" required defaultValue={editDefaults.when} />
                </label>
                <label>
                  Minutes
                  <input name="duration" type="number" min={1} max={600} required defaultValue={editDefaults.duration} />
                </label>
                <label>
                  Meeting link
                  <input name="meetingLink" type="url" required defaultValue={editDefaults.meetingLink} />
                </label>
                {editDefaults.showFee && (
                  <label>
                    Fee (₹)
                    <input name="fee" type="number" min={0} required defaultValue={editDefaults.fee} />
                  </label>
                )}
                <label className="col-span-full">
                  Internal notes
                  <textarea name="notes" maxLength={2000} defaultValue={editDefaults.notes} />
                </label>
              </SessionForm>
            </TabsContent>
          )}

          {canReview && reviewDefaults && (
            <TabsContent
              value="followup"
              className="space-y-4 [&_label]:grid [&_label]:gap-1.5 [&_input]:min-w-0 [&_input]:rounded-lg [&_input]:border [&_input]:p-2 [&_select]:rounded-lg [&_select]:border [&_select]:p-2 [&_textarea]:rounded-lg [&_textarea]:border [&_textarea]:p-2 dark:[&_select]:bg-slate-800"
            >
              <SessionForm key={version} action="review" id={id} version={version}>
                <label>
                  Connection
                  <select name="connection" defaultValue={reviewDefaults.connection}>
                    <option value="">Awaiting follow-up</option>
                    {connections.map((c) => (
                      <option key={c} value={c}>
                        {label(c)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Responsible head email
                  <input type="email" name="head" defaultValue={reviewDefaults.headEmail} />
                </label>
                <label>
                  Conversion
                  <select name="conversion" defaultValue={reviewDefaults.conversion}>
                    {conversions.map((c) => (
                      <option key={c} value={c}>
                        {label(c)}
                      </option>
                    ))}
                  </select>
                </label>
                {reviewDefaults.showFee && (
                  <label>
                    Demo fee (₹)
                    <input name="fee" type="number" min={0} required defaultValue={reviewDefaults.fee} />
                  </label>
                )}
              </SessionForm>

              <div className="space-y-2 border-t border-slate-100 pt-4 dark:border-slate-800">
                <h3 className="font-medium">Follow-up log</h3>
                <div className="max-h-48 space-y-2 overflow-y-auto">
                  {!followUps?.length && (
                    <p className="text-slate-500 dark:text-slate-400">No follow-up notes yet.</p>
                  )}
                  {followUps?.map((f) => (
                    <div key={f.id} className="rounded-lg bg-slate-100 p-2 text-xs dark:bg-slate-800">
                      <p className="font-medium">
                        {f.author.name} · {new Date(f.createdAt).toLocaleString()}
                      </p>
                      <p className="whitespace-pre-wrap break-words">{f.note}</p>
                    </div>
                  ))}
                </div>
                <SessionForm key={"fu-" + version + "-" + (followUps?.length ?? 0)} action="followup" id={id} version={version}>
                  <label className="col-span-full">
                    Add a follow-up note
                    <textarea name="note" required maxLength={2000} rows={3} />
                  </label>
                </SessionForm>
              </div>
            </TabsContent>
          )}

          {canMarkAttendance && (
            <TabsContent
              value="attendance"
              className="[&_label]:grid [&_label]:gap-1.5 [&_select]:rounded-lg [&_select]:border [&_select]:p-2 [&_textarea]:rounded-lg [&_textarea]:border [&_textarea]:p-2 dark:[&_select]:bg-slate-800"
            >
              <SessionForm
                key={version}
                action="attendance"
                id={id}
                version={version}
                feedback={demo ? (feedback ?? "") : undefined}
                attendance={attendance}
                freeze={freeze}
              >
                {!demo &&
                  participants?.map((p) => (
                    <label key={p.studentId}>
                      {p.name}
                      <select
                        name={"mark-" + p.studentId}
                        required
                        defaultValue={p.present == null ? "" : p.present ? "present" : "absent"}
                      >
                        <option value="">Choose attendance</option>
                        <option value="present">Present</option>
                        <option value="absent">Absent</option>
                      </select>
                    </label>
                  ))}
              </SessionForm>
            </TabsContent>
          )}

          {canDelete && (
            <TabsContent value="delete" className="space-y-3">
              <p className="text-slate-600 dark:text-slate-400">
                {done
                  ? "Deactivating hides this session from the list. Its payout and attendance history is kept."
                  : "Deleting removes this session. It has no attendance or payout yet."}
              </p>
              <SessionForm key={version} action="delete" id={id} version={version} />
            </TabsContent>
          )}
        </Tabs>
      </Dialog>
    </>
  );
}
