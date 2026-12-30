import { prisma } from "@/lib/prisma";
import { Role } from "@/lib/enums";
import { createNotification } from "@/lib/notifications";

/** Chocolate Points: how many fit in a month, and how many win the chocolate. */
export const MAX_POINTS = 40;
export const REWARD_THRESHOLD = 38;

/** Works out a student's Chocolate Points for a month again: class answers plus tournament points. */
export async function recalcEligibility(studentProfileId: string, month: string) {
  const [answers, tournaments, existing] = await Promise.all([
    prisma.chocolateQuestionRecord.aggregate({ where: { studentProfileId, month }, _sum: { points: true } }),
    prisma.chocolateTournamentPoint.aggregate({ where: { studentProfileId, month }, _sum: { points: true } }),
    prisma.chocolateEligibility.findUnique({ where: { studentProfileId_month: { studentProfileId, month } } }),
  ]);
  const sum = (answers._sum.points ?? 0) + (tournaments._sum.points ?? 0);
  const total = Math.min(Math.max(sum, 0), MAX_POINTS);
  const isEligible = total >= REWARD_THRESHOLD;
  return prisma.chocolateEligibility.upsert({
    where: { studentProfileId_month: { studentProfileId, month } },
    create: { studentProfileId, month, totalPoints: total, isEligible, eligibleAt: isEligible ? new Date() : null },
    update: { totalPoints: total, isEligible, eligibleAt: isEligible && !existing?.isEligible ? new Date() : (existing?.eligibleAt ?? null) },
  });
}

/** Tells the student and the admins that the chocolate is won. Each is told once a month. */
export async function notifyChocolateWon(student: { studentProfileId: string; userId: string; name: string }, month: string, totalPoints: number) {
  await createNotification({
    recipientId: student.userId,
    type: "CHOCOLATE_ELIGIBLE",
    title: "🎉 Chocolate Reward Unlocked!",
    message: `Congratulations! You've earned ${totalPoints} marks this month. Claim your chocolate reward!`,
    eventKey: `CHOCOLATE_ELIGIBLE:${student.studentProfileId}:${month}`,
    href: "/student",
  });
  const admins = await prisma.user.findMany({ where: { role: Role.ADMIN }, select: { id: true } });
  await Promise.all(
    admins.map((admin) =>
      createNotification({
        recipientId: admin.id,
        type: "CHOCOLATE_ELIGIBLE",
        title: "🍫 Student Eligible for Chocolate",
        message: `${student.name} has reached ${totalPoints} marks and is eligible for the chocolate reward.`,
        eventKey: `CHOCOLATE_ELIGIBLE_ADMIN:${student.studentProfileId}:${month}:${admin.id}`,
        href: "/admin/chocolate",
      }),
    ),
  );
}
