"use server";

import { z } from "zod";
import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/dal";
import { prisma } from "@/lib/prisma";
import {
  connections,
  conversions,
  sessionPay,
  words,
} from "@/lib/session-rules";

const feeInput = z
  .string()
  .regex(/^\d{1,7}$/)
  .transform(Number);

export async function suggestAccounts(
  role: "TEACHER" | "STUDENT",
  input: string,
) {
  await requireRole(["ADMIN"]);
  const query = z.string().trim().max(120).safeParse(input);
  if (!query.success || (role !== "TEACHER" && role !== "STUDENT"))
    return { items: [], more: false };
  const term = query.data;
  if (term.length === 1) return { items: [], more: false };
  const contains = term.replace(/[\\%_]/g, "\\$&");
  const accounts = await prisma.user.findMany({
    where: {
      role,
      isActive: true,
      ...(role === "TEACHER" && { coachProfile: { isNot: null } }),
      ...(term && {
        OR: [
          { name: { contains, mode: "insensitive" } },
          { email: { contains, mode: "insensitive" } },
        ],
      }),
    },
    select: { name: true, email: true },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    take: 9,
  });
  return { items: accounts.slice(0, 8), more: accounts.length > 8 };
}
const schedule = z.object({
  kind: z.enum(["DEMO", "COVER_UP", "MASTERCLASS"]),
  title: z.string().trim().min(1).max(120),
  coach: z.string().trim().toLowerCase().email(),
  students: z.string().max(12000),
  lead: z.string().trim().max(120),
  contact: z.string().trim().max(150),
  when: z.iso.datetime({ local: true }).refine((value) => !value.endsWith("Z")),
  duration: z.coerce.number().int().min(1).max(600),
  meetingLink: z.url({ protocol: /^https$/ }).refine((value) => {
    if (!URL.canParse(value)) return false;
    const host = new URL(value).hostname.replace(/\.$/, "");
    return (
      process.env.MICROSOFT_TEAMS_ENABLED === "true" ||
      !/(^|\.)teams\.(microsoft\.com|live\.com|cloud\.microsoft|ms)$/i.test(
        host,
      )
    );
  }, "Microsoft Teams is disabled. Use another meeting link."),
  notes: z.string().trim().max(2000),
  fee: feeInput,
});

function refresh() {
  for (const path of [
    "/admin/demos",
    "/teacher/demos",
    "/student/demos",
    "/coordinator",
    "/admin/special-sessions",
    "/teacher/special-sessions",
    "/admin/payouts",
    "/teacher/payouts",
  ])
    revalidatePath(path);
  return "Saved";
}

export async function scheduleSession(_: string, form: FormData) {
  const user = await requireRole(["ADMIN", "COORDINATOR"]);
  if (user.role === "COORDINATOR" && String(form.get("kind")) !== "DEMO")
    return "Coordinators can only schedule demo classes.";
  const input = schedule.safeParse(Object.fromEntries(form));
  if (!input.success)
    return (
      "Check " +
      input.error.issues[0].path.join(".") +
      ". " +
      input.error.issues[0].message
    );
  const {
    kind,
    title,
    coach,
    students,
    lead,
    contact,
    when,
    duration,
    meetingLink,
    notes,
    fee,
  } = input.data;
  const emails = [
    ...new Set(
      students
        .toLowerCase()
        .split(/[,;\s]+/)
        .filter(Boolean),
    ),
  ];
  if (kind === "DEMO" && emails.length > 1)
    return "Select one student per demo.";
  if (emails.length && (lead || contact))
    return "Use either a student account or lead details.";
  if (!emails.length && (kind !== "DEMO" || !lead || !contact))
    return "Enter student emails or a demo lead name and contact.";
  if (emails.length > 100) return "Use up to 100 students.";
  const [teacher, roster] = await Promise.all([
    prisma.coachProfile.findFirst({
      where: { user: { email: coach, role: "TEACHER", isActive: true } },
      select: { id: true },
    }),
    prisma.user.findMany({
      where: { email: { in: emails }, role: "STUDENT", isActive: true },
      select: { id: true },
      take: 100,
    }),
  ]);
  if (!teacher) return "No active coach found for this email.";
  if (roster.length !== emails.length)
    return "Check the student emails. Each must belong to an active student.";
  const scheduledAt = new Date(when + "+05:30");
  // Stable identity prevents concurrent retries from issuing two payable rows.
  const id =
    "session-" +
    createHash("sha256")
      .update(
        JSON.stringify([
          kind,
          teacher.id,
          scheduledAt.toISOString(),
          roster.map((s) => s.id).sort(),
          contact.toLowerCase().replace(/\s/g, ""),
        ]),
      )
      .digest("hex");
  if (
    await prisma.portalSession.findUnique({
      where: { id },
      select: { id: true },
    })
  )
    return "This session is already scheduled. Check the existing session.";
  try {
    await prisma.portalSession.create({
      data: {
        id,
        kind,
        title,
        coachId: teacher.id,
        lead: lead || null,
        leadContact: contact || null,
        scheduledAt,
        duration,
        meetingLink,
        notes,
        fee,
        createdBy: user.id,
        participants: {
          create: roster.map((student) => ({ studentId: student.id })),
        },
      },
    });
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "P2002")
      return "This session is already scheduled. Check the existing session.";
    throw error;
  }
  return refresh();
}

export async function updateSession(_: string, form: FormData) {
  const user = await requireRole(["ADMIN", "COORDINATOR", "TEACHER"]);
  const field = (name: string) => String(form.get(name) ?? "").trim();
  const current = await prisma.portalSession.findFirst({
    where: {
      id: field("id"),
      ...(user.role === "TEACHER" ? { coach: { userId: user.id } } : {}),
      ...(user.role === "COORDINATOR" ? { kind: "DEMO" } : {}),
    },
    include: { participants: { select: { studentId: true }, take: 100 } },
  });
  if (!current) return "Session unavailable.";
  const stale = "This session changed. Refresh to see the latest version.";
  if (String(current.version) !== field("version")) return stale;
  const demo = current.kind === "DEMO";
  const admin = user.role === "ADMIN";
  const canManage = admin || (user.role === "COORDINATOR" && demo);
  if (field("action") === "delete") {
    if (!canManage) return "Access denied.";
    if (current.completedAt) {
      // Completed sessions feed payouts and attendance logs; deactivate instead of deleting.
      const archived = await prisma.portalSession.updateMany({
        where: { id: current.id, version: current.version, archivedAt: null },
        data: { archivedAt: new Date(), version: { increment: 1 } },
      });
      return archived.count ? refresh() : stale;
    }
    const gone = await prisma.portalSession.deleteMany({
      where: { id: current.id, version: current.version, completedAt: null },
    });
    return gone.count ? refresh() : stale;
  }
  if (field("action") === "edit") {
    if (user.role === "TEACHER") return "Access denied.";
    if (current.completedAt) return "Completed sessions cannot be edited.";
    const edit = schedule
      .pick({ title: true, when: true, duration: true, meetingLink: true, notes: true })
      .safeParse(Object.fromEntries(form));
    if (!edit.success)
      return "Check " + edit.error.issues[0].path.join(".") + ". " + edit.error.issues[0].message;
    const newFee = admin ? feeInput.safeParse(field("fee")) : { success: true as const, data: current.fee };
    if (!newFee.success) return "Check the fee.";
    const { when, ...rest } = edit.data;
    // Re-scheduling a missed demo puts it back on the active list.
    const connection = current.connection === "DEMO_NOT_HELD" ? null : current.connection;
    const done = await prisma.portalSession.updateMany({
      where: { id: current.id, version: current.version, completedAt: null },
      data: {
        ...rest,
        scheduledAt: new Date(when + "+05:30"),
        fee: newFee.data,
        connection,
        ...sessionPay({ kind: current.kind, fee: newFee.data, connection, conversion: current.conversion, completedAt: null }),
        version: { increment: 1 },
      },
    });
    return done.count ? refresh() : stale;
  }
  if (field("action") === "followup") {
    if (!demo || !canManage) return "Access denied.";
    const note = field("note");
    if (!note || note.length > 2000)
      return "Enter a follow-up note (up to 2000 characters).";
    await prisma.sessionFollowUp.create({
      data: { sessionId: current.id, authorId: user.id, note },
    });
    return refresh();
  }
  const { id, version, kind } = current;
  let {
    fee,
    connection,
    conversion,
    headId,
    completedAt,
    attendance,
    feedback,
    feedbackSubmittedAt,
    feedbackLocked,
  } = current;
  const present: string[] = [];
  const absent: string[] = [];
  if (field("action") === "review") {
    if (!demo || user.role === "TEACHER") return "Access denied.";
    const review = z
      .object({
        connection: z.enum(connections).nullable(),
        conversion: z.enum(conversions),
        fee: feeInput,
      })
      .safeParse({
        connection: field("connection") || null,
        conversion: field("conversion"),
        fee: admin ? field("fee") : String(fee),
      });
    if (!review.success) return "Check the fee and statuses.";
    ({ fee, connection, conversion } = review.data);
    if (
      conversion !== "PENDING_DECISION" &&
      (!completedAt || connection === "DEMO_NOT_HELD")
    )
      return "Submit attendance and feedback for a held demo before finalizing conversion.";
    const email = field("head").toLowerCase();
    const head = email
      ? await prisma.user.findFirst({
          where: {
            email,
            isActive: true,
            role: { in: ["ADMIN", "COORDINATOR"] },
          },
          select: { id: true },
        })
      : null;
    if (!head && (email || connection === "HEAD_ASSIGNED"))
      return "Enter an active admin or coordinator email.";
    headId = head?.id ?? null;
    feedbackLocked = feedbackLocked || conversion !== "PENDING_DECISION";
  } else if (field("action") === "attendance") {
    if (user.role === "COORDINATOR") return "Access denied.";
    if (connection === "DEMO_NOT_HELD")
      return "This demo was marked as not held.";
    if (current.scheduledAt > new Date())
      return "Attendance opens at the scheduled time.";
    if (demo) {
      const mark = field("attendance");
      if (!["present", "absent"].includes(mark))
        return "Mark attendance first.";
      if (
        !admin &&
        (feedbackLocked || (completedAt && attendance !== (mark === "present")))
      )
        return "Attendance or feedback is locked.";
      attendance = mark === "present";
      feedback = field("feedback");
      if (words(feedback) < 50 || feedback.length > 10000)
        return "Enter at least 50 words and at most 10,000 characters.";
      feedbackSubmittedAt = new Date();
    } else {
      for (const { studentId } of current.participants) {
        const mark = field("mark-" + studentId);
        if (!["present", "absent"].includes(mark))
          return "Mark attendance for every student.";
        (mark === "present" ? present : absent).push(studentId);
      }
    }
    completedAt ??= new Date();
  } else return "Unknown action.";

  // The version predicate also protects against a conversion racing a coach edit.
  const saved = await prisma.$transaction(async (tx) => {
    const result = await tx.portalSession.updateMany({
      where: { id, version },
      data: {
        fee,
        connection,
        conversion,
        headId,
        completedAt,
        attendance,
        feedback,
        feedbackSubmittedAt,
        feedbackLocked,
        ...sessionPay({ kind, fee, connection, conversion, completedAt }),
        version: { increment: 1 },
      },
    });
    if (!result.count) return false;
    for (const [ids, value] of [
      [present, true],
      [absent, false],
    ] as const) {
      if (ids.length)
        await tx.sessionParticipant.updateMany({
          where: { sessionId: id, studentId: { in: ids } },
          data: { present: value },
        });
    }
    return true;
  });
  return saved ? refresh() : stale;
}
