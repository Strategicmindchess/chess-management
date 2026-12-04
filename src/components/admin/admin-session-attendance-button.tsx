'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check, ClipboardCheck, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { AttendanceStatus } from '@/lib/enums';
import { adminMarkClassAttendance } from '@/actions/class-log-actions';

type Student = { id: string; name: string };

export function AdminSessionAttendanceButton({
  instanceId, students, marked, onSuccess,
}: { instanceId: string; students: Student[]; marked: boolean; onSuccess?: () => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [topic, setTopic] = useState('');
  const [duration, setDuration] = useState('60');
  const [attendance, setAttendance] = useState<Record<string, AttendanceStatus>>(
    Object.fromEntries(students.map((student) => [student.id, AttendanceStatus.PRESENT]))
  );
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  if (marked) return <span className="inline-flex items-center gap-1 text-xs text-emerald-400"><Check className="h-3.5 w-3.5" /> Attendance recorded</span>;

  async function submit() {
    if (topic.trim().length < 3 || !Number.isInteger(Number(duration)) || Number(duration) < 1) {
      setMessage({ text: 'Enter a topic and valid class duration', error: true });
      return;
    }
    setSaving(true);
    const result = await adminMarkClassAttendance({
      classInstanceId: instanceId,
      topicCovered: topic.trim(),
      durationMins: Number(duration),
      attendance: students.map((student) => ({ studentId: student.id, status: attendance[student.id] })),
    });
    setSaving(false);
    if (!result.success) { setMessage({ text: result.error || 'Could not save attendance', error: true }); return; }
    setMessage({ text: 'Session attendance recorded' });
    setOpen(false);
    onSuccess?.();
    router.refresh();
  }

  return <div className="space-y-2">
    <Button size="sm" variant="secondary" onClick={() => setOpen((value) => !value)} className="gap-1.5">
      <ClipboardCheck className="h-4 w-4" /> Mark attendance
    </Button>
    {open && <div className="w-full min-w-72 space-y-3 rounded-lg border border-slate-700 bg-slate-950 p-3">
      <p className="text-xs text-slate-400">Admin can record the session even if the coach did not join.</p>
      {message && <p role="status" className={`text-xs ${message.error ? 'text-rose-400' : 'text-emerald-400'}`}>{message.text}</p>}
      <Input value={topic} onChange={(event) => setTopic(event.target.value)} placeholder="Topic covered" />
      <Input type="number" min="1" value={duration} onChange={(event) => setDuration(event.target.value)} placeholder="Duration (minutes)" />
      <div className="max-h-48 space-y-2 overflow-y-auto">
        {students.map((student) => <label key={student.id} className="flex items-center justify-between gap-2 text-sm text-slate-200">
          <span>{student.name}</span>
          <select className="rounded border border-slate-700 bg-slate-900 px-2 py-1" value={attendance[student.id]} onChange={(event) => setAttendance((current) => ({ ...current, [student.id]: event.target.value as AttendanceStatus }))}>
            <option value={AttendanceStatus.PRESENT}>Present</option>
            <option value={AttendanceStatus.ABSENT}>Absent</option>
          </select>
        </label>)}
        {students.length === 0 && <p className="text-xs text-slate-500">No students enrolled.</p>}
      </div>
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)} disabled={saving}>Cancel</Button>
        <Button size="sm" onClick={submit} disabled={saving}>{saving && <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />}Save attendance</Button>
      </div>
    </div>}
  </div>;
}
