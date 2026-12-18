import { prisma } from "@/lib/prisma";
import { label } from "@/lib/session-rules";

// Use the same stored amounts for the admin and coach monthly summaries.
export async function sessionTotals(
  startDate: Date,
  endDate: Date,
  coachId?: string,
) {
  const groups = await prisma.portalSession.groupBy({
    by: ["coachId", "kind"],
    where: {
      coachId,
      scheduledAt: { gte: startDate, lte: endDate },
      payoutStatus: { in: ["Provisional", "Earned"] },
    },
    _count: true,
    _sum: { payoutAmount: true, duration: true },
  });
  return groups.map((group) => ({
    coachProfileId: group.coachId,
    batchId: "session-" + group.kind,
    batch: { name: label(group.kind), code: group.kind },
    sessions: group._count,
    payoutAmount: group._sum.payoutAmount ?? 0,
    durationMins: group._sum.duration ?? 0,
    penaltyWaived: true,
    penaltyAmount: 0,
  }));
}
