import Link from "next/link";
import { formatInTimeZone } from "date-fns-tz";
import { requireRole } from "@/lib/dal";
import { Role } from "@/lib/enums";
import { prisma } from "@/lib/prisma";
import { TIME_ZONE, formatClassTiming } from "@/lib/timezone";
import { getClassroomSettings } from "@/lib/classroom/service";
import { ClassroomSettingsForm } from "@/components/classroom/admin-settings-form";

export const dynamic = "force-dynamic";

const ACTION_LABEL: Record<string, string> = {
  STARS_AWARDED: "Stars awarded",
  SCORES_RESET: "Batch scores reset",
  SCORING_CHANGED: "Practice scoring changed",
  CHAT_MESSAGE_REMOVED: "Chat message removed",
  CHAT_ON: "Chat switched on",
  CHAT_OFF: "Chat paused",
  GAME_RESULT_MANUAL: "Game result entered by hand",
  POSITION_PUBLISHED: "Position published",
  TOURNAMENT_CREATED: "Tournament created",
  TOURNAMENT_ROUND_STARTED: "Tournament round started",
  TOURNAMENT_FINISHED: "Tournament finished",
  PUZZLE_CHALLENGE_STARTED: "Puzzle challenge started",
  PUZZLE_CHALLENGE_ENDED: "Puzzle challenge ended",
  CLASS_ENDED: "Class ended",
};

/** Super Admin: every classroom, the switches, and the audit trail of stars and score changes. */
export default async function AdminClassroomsPage({ searchParams }: { searchParams: Promise<{ log?: string }> }) {
  await requireRole([Role.ADMIN]);
  const { log } = await searchParams;
  const onlyScores = log !== "all";

  const [settings, sessions, audit] = await Promise.all([
    getClassroomSettings(),
    prisma.classroomSession.findMany({
      orderBy: { openedAt: "desc" },
      take: 60,
      include: { _count: { select: { positions: true, tournaments: true, challenges: true } } },
    }),
    prisma.classroomAudit.findMany({
      where: onlyScores ? { action: { in: ["STARS_AWARDED", "SCORES_RESET", "SCORING_CHANGED", "GAME_RESULT_MANUAL"] } } : {},
      orderBy: { createdAt: "desc" },
      take: 100,
    }),
  ]);

  const [instances, batches, users, stars] = await Promise.all([
    prisma.classInstance.findMany({ where: { id: { in: sessions.map((s) => s.classInstanceId) } }, select: { id: true, date: true, startTime: true, endTime: true, lectureName: true } }),
    prisma.batch.findMany({ where: { id: { in: [...new Set([...sessions.map((s) => s.batchId), ...audit.map((a) => a.batchId)])] } }, select: { id: true, name: true } }),
    prisma.user.findMany({ where: { id: { in: [...new Set(audit.map((a) => a.actorUserId))] } }, select: { id: true, name: true } }),
    prisma.classStar.groupBy({ by: ["sessionId"], where: { sessionId: { in: sessions.map((s) => s.id) } }, _sum: { count: true } }),
  ]);
  const inst = new Map(instances.map((i) => [i.id, i]));
  const batch = new Map(batches.map((b) => [b.id, b.name]));
  const who = new Map(users.map((u) => [u.id, u.name]));
  const starsBy = new Map(stars.map((s) => [s.sessionId, s._sum.count ?? 0]));
  const studentIds = [...new Set(audit.map((a) => (a.detail as { studentProfileId?: string })?.studentProfileId).filter(Boolean) as string[])];
  const studentNames = new Map(
    (await prisma.studentProfile.findMany({ where: { id: { in: studentIds } }, select: { id: true, user: { select: { name: true } } } })).map((s) => [s.id, s.user.name]),
  );

  return (
    <div className="space-y-6 pb-10">
      <div>
        <h1 className="smc-page-title smc-serif text-[30px] font-bold leading-tight sm:text-[40px]">Live Classrooms</h1>
        <p className="smc-page-subtitle mt-1 text-[15px] sm:text-[17px]">Every interactive classroom, its saved results, and an audit of stars and score changes.</p>
      </div>

      <ClassroomSettingsForm initial={settings} />

      <section className="smc-card !rounded-[22px] p-4 sm:p-5">
        <h2 className="mb-3 text-[19px] font-bold text-[#1a1714]">Classrooms</h2>
        {sessions.length === 0 ? (
          <p className="text-[14px] text-[#7a6e62]">No classroom has been opened yet. A classroom opens when a coach or student presses Join Class.</p>
        ) : (
          <div className="-mx-1 overflow-x-auto px-1">
            <table className="w-full min-w-[640px] text-[14px]">
              <thead>
                <tr className="text-left text-[12px] text-[#7a6e62]">
                  <th className="py-1">Date</th><th className="py-1">Batch</th><th className="py-1">Status</th>
                  <th className="py-1 text-right">Positions</th><th className="py-1 text-right">Tournaments</th><th className="py-1 text-right">Puzzle challenges</th><th className="py-1 text-right">Stars</th><th />
                </tr>
              </thead>
              <tbody>
                {sessions.map((s) => {
                  const i = inst.get(s.classInstanceId);
                  return (
                    <tr key={s.id} className="border-t border-[#efe5d7]">
                      <td className="py-2 text-[#1a1714]">
                        {i ? formatInTimeZone(i.date, TIME_ZONE, "d MMM yyyy") : formatInTimeZone(s.openedAt, TIME_ZONE, "d MMM yyyy")}
                        {i && <span className="block text-[12px] text-[#7a6e62]">{formatClassTiming(i.startTime, i.endTime)}</span>}
                      </td>
                      <td className="py-2 font-semibold text-[#1a1714]">{batch.get(s.batchId) ?? "—"}{i?.lectureName ? <span className="block text-[12px] font-normal text-[#7a6e62]">{i.lectureName}</span> : null}</td>
                      <td className="py-2">
                        <span className={`rounded-full px-2.5 py-1 text-[12px] font-bold ${s.status === "OPEN" ? "bg-[#e3f4e1] text-[#1f7a32]" : "bg-[#f3ece2] text-[#4a4038]"}`}>{s.status === "OPEN" ? "Open" : "Ended"}</span>
                      </td>
                      <td className="py-2 text-right">{s._count.positions}</td>
                      <td className="py-2 text-right">{s._count.tournaments}</td>
                      <td className="py-2 text-right">{s._count.challenges}</td>
                      <td className="py-2 text-right text-[#c8892a]">{starsBy.get(s.id) ?? 0}</td>
                      <td className="py-2 pl-3 text-right">
                        <Link href={`/admin/classrooms/${s.id}`} className="font-semibold text-[#a87412] hover:underline">Open</Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="smc-card !rounded-[22px] p-4 sm:p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[19px] font-bold text-[#1a1714]">Audit log</h2>
          <div className="inline-flex rounded-full border border-[#e3d8c9] p-0.5 text-[13px] font-semibold">
            <Link href="/admin/classrooms" className={`rounded-full px-3 py-1.5 ${onlyScores ? "bg-[#3a2210] text-white" : "text-[#4a4038]"}`}>Stars & scores</Link>
            <Link href="/admin/classrooms?log=all" className={`rounded-full px-3 py-1.5 ${!onlyScores ? "bg-[#3a2210] text-white" : "text-[#4a4038]"}`}>Everything</Link>
          </div>
        </div>
        {audit.length === 0 ? (
          <p className="text-[14px] text-[#7a6e62]">Nothing logged yet.</p>
        ) : (
          <ul className="divide-y divide-[#efe5d7]">
            {audit.map((a) => {
              const d = a.detail as Record<string, unknown>;
              const extra =
                a.action === "STARS_AWARDED"
                  ? `${studentNames.get(String(d.studentProfileId)) ?? "Student"} · ${d.count}★ · “${d.reason}”`
                  : a.action === "SCORING_CHANGED"
                    ? `+${d.correct} correct · +${d.firstBonus} first · ${d.wrong} wrong`
                    : a.action === "GAME_RESULT_MANUAL"
                      ? `Result ${d.result}${d.previous ? ` (was ${d.previous})` : ""}`
                      : "";
              return (
                <li key={a.id} className="flex flex-col gap-0.5 py-2 text-[14px] sm:flex-row sm:items-center sm:justify-between">
                  <span>
                    <b className="text-[#1a1714]">{ACTION_LABEL[a.action] ?? a.action}</b>
                    <span className="text-[#4a4038]"> · {batch.get(a.batchId) ?? "—"}{extra ? ` · ${extra}` : ""}</span>
                  </span>
                  <span className="shrink-0 text-[12px] text-[#7a6e62]">
                    {who.get(a.actorUserId) ?? "Someone"} · {formatInTimeZone(a.createdAt, TIME_ZONE, "d MMM, h:mm a")}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
