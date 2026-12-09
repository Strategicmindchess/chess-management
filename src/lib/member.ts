import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";

/**
 * A STUDENT user is considered an active "student" only if they have at least
 * one batch enrollment. Otherwise they are a "member" — a signed-up user who
 * has not yet been placed in a batch. Members see a restricted dashboard
 * and are blocked from leaderboards, profiles, and student data.
 *
 * Source of truth: BatchStudent table. Dynamic — the moment an admin enrolls
 * or unenrolls a student, this value flips.
 */
export const hasActiveBatch = cache(async (userId: string): Promise<boolean> => {
  const enrollment = await prisma.batchStudent.findFirst({
    where: { student: { userId } },
    select: { id: true },
  });
  return Boolean(enrollment);
});

/**
 * Guard for pages and routes that are only for batched students, not members.
 * Redirects members to their restricted dashboard.
 */
export async function requireBatchStudent(userId: string) {
  const ok = await hasActiveBatch(userId);
  if (!ok) redirect("/student");
}
