import type { Prisma } from "@/generated/prisma/client";
import { getISTStartOfDay } from "@/lib/timezone";

type RateChange = {
  batchId: string;
  oldRate: number;
  newRate: number;
  /** Set only when the batch gets a different coach in the same edit. */
  newCoachId?: string | null;
};

/**
 * Every class stores its own coach pay when it is scheduled. When a batch's
 * rate changes, this moves its upcoming classes (today onwards) to the new one.
 *
 * Left alone on purpose:
 * - classes with a special amount (anything other than the old batch rate)
 * - classes already held, and past classes still waiting for attendance
 * - when the coach changes too: classes that stay with the previous coach
 *
 * Cancelled classes are included because they can be put back on the calendar.
 */
export async function applyNewRateToUpcomingClasses(
  tx: Prisma.TransactionClient,
  { batchId, oldRate, newRate, newCoachId }: RateChange,
  now = new Date(),
) {
  if (oldRate === newRate) return 0;
  const { count } = await tx.classInstance.updateMany({
    where: {
      batchId,
      coachPay: oldRate,
      AND: [
        { OR: [{ status: "SCHEDULED", date: { gte: getISTStartOfDay(now) } }, { status: "CANCELLED" }] },
        ...(newCoachId === undefined ? [] : [{ OR: [{ coachProfileId: null }, { coachProfileId: newCoachId }] }]),
      ],
    },
    data: { coachPay: newRate },
  });
  return count;
}
