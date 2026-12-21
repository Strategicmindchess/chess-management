"use client";

import { useState, useTransition, type ReactNode } from "react";
import { scheduleSession, updateSession } from "@/actions/portal-sessions";
import { words } from "@/lib/session-rules";
import { AccountPicker } from "./account-picker";

export function SessionForm({
  children,
  action,
  id,
  version,
  feedback,
  attendance,
  freeze = false,
}: {
  children?: ReactNode;
  action: "schedule" | "review" | "attendance" | "edit" | "delete" | "followup";
  id?: string;
  version?: number;
  feedback?: string;
  attendance?: boolean | null;
  freeze?: boolean;
}) {
  const [message, setMessage] = useState("");
  const [busy, startTransition] = useTransition();
  const [text, setText] = useState(feedback ?? "");
  const [mark, setMark] = useState(
    attendance == null ? "" : attendance ? "present" : "absent",
  );
  const count = words(text);
  const blocked = feedback !== undefined && (!mark || count < 50);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (action === "delete" && !confirm("Delete (or deactivate, if already completed) this session?")) return;
        const form = event.currentTarget;
        const data = new FormData(form);
        const submit = action === "schedule" ? scheduleSession : updateSession;
        setMessage("");
        startTransition(async () => {
          try {
            const result = await submit("", data);
            setMessage(result);
            if (result === "Saved" && (action === "schedule" || action === "followup"))
              form.reset();
          } catch {
            setMessage("Could not confirm the save. Refresh before retrying.");
          }
        });
      }}
      className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
    >
      <input type="hidden" name="action" value={action} />
      <input type="hidden" name="id" value={id ?? ""} />
      <input type="hidden" name="version" value={version ?? 0} />
      {children}
      {feedback !== undefined && (
        <>
          <label>
            Attendance
            {freeze && <input type="hidden" name="attendance" value={mark} />}
            <select
              required
              disabled={freeze}
              name="attendance"
              value={mark}
              onChange={(e) => setMark(e.target.value)}
            >
              <option value="">Choose attendance</option>
              <option value="present">Present</option>
              <option value="absent">Absent</option>
            </select>
          </label>
          <label className="col-span-full">
            Coach feedback
            <textarea
              name="feedback"
              required
              rows={5}
              maxLength={10000}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <span
              className={
                count < 50
                  ? "text-amber-700 dark:text-amber-300"
                  : "text-emerald-600"
              }
            >
              {count} words · Minimum 50
            </span>
          </label>
        </>
      )}
      <div className="col-span-full flex items-center gap-4">
        <button
          disabled={busy || blocked}
          className="rounded-lg bg-brand-600 px-4 py-2 font-semibold text-white disabled:opacity-40"
        >
          {busy
            ? "Saving…"
            : action === "schedule"
              ? "Schedule session"
              : action === "review"
                ? "Save follow-up"
                : action === "edit"
                  ? "Save changes"
                  : action === "delete"
                    ? "Delete session"
                    : action === "followup"
                      ? "Add follow-up"
                      : "Save attendance & log"}
        </button>
        <span
          role="status"
          className={message === "Saved" ? "text-emerald-600" : "text-red-600"}
        >
          {message}
        </span>
      </div>
    </form>
  );
}

export function Schedule({ demo }: { demo: boolean }) {
  return (
    <details className="rounded-xl border border-brand-500/30 bg-white p-5 dark:bg-slate-900">
      <summary className="cursor-pointer font-semibold text-brand-700 dark:text-brand-300">
        + Schedule {demo ? "a demo" : "a special session"}
      </summary>
      <SessionForm action="schedule">
        {demo ? (
          <input type="hidden" name="kind" value="DEMO" />
        ) : (
          <label>
            Session type
            <select name="kind">
              <option value="COVER_UP">Cover-up</option>
              <option value="MASTERCLASS">Masterclass</option>
            </select>
          </label>
        )}
        <label>
          Title
          <input
            name="title"
            required
            maxLength={120}
            defaultValue={demo ? "Trial class" : ""}
          />
        </label>
        <AccountPicker role="TEACHER" />
        <AccountPicker role="STUDENT" multiple={!demo} />
        {demo ? (
          <>
            <label>
              Unregistered lead name
              <input name="lead" placeholder="Instead of student email" />
            </label>
            <label>
              Lead phone or email
              <input name="contact" />
            </label>
          </>
        ) : (
          <>
            <input name="lead" type="hidden" value="" />
            <input name="contact" type="hidden" value="" />
          </>
        )}
        <label>
          Starts (IST)
          <input name="when" type="datetime-local" required />
        </label>
        <label>
          Minutes
          <input
            name="duration"
            type="number"
            min={1}
            max={600}
            required
            defaultValue={55}
          />
        </label>
        <label>
          Meeting link
          <input
            name="meetingLink"
            type="url"
            placeholder="https://"
            required
          />
        </label>
        <label>
          {demo ? "Demo fee" : "Coach session rate"} (₹)
          <input
            name="fee"
            type="number"
            required
            min={0}
            defaultValue={demo ? 100 : undefined}
          />
        </label>
        <label className="col-span-full">
          Internal notes
          <textarea name="notes" maxLength={2000} />
        </label>
      </SessionForm>
    </details>
  );
}
