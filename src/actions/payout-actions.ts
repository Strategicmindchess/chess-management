"use server";

import { prisma } from "@/lib/prisma";
import { sessionTotals } from "@/services/session-payouts";
import { requireRole } from "@/lib/dal";
import { Role } from "@/lib/enums";
import { fromZonedTime } from "date-fns-tz";
import { createNotification } from "@/lib/notifications";
import { NotificationType, NotifPriority } from "@/generated/prisma/client";

function getAsiaKolkataMonthBoundaries(monthString: string) {
  const [yearStr, monthStrPart] = monthString.split("-");
  const year = parseInt(yearStr, 10);
  const month = parseInt(monthStrPart, 10) - 1;
  const lastDay = new Date(year, month + 1, 0).getDate();

  const startDate = fromZonedTime(`${yearStr}-${monthStrPart}-01 00:00:00`, "Asia/Kolkata");
  const endDate = fromZonedTime(`${yearStr}-${monthStrPart}-${lastDay} 23:59:59.999`, "Asia/Kolkata");

  return { startDate, endDate };
}

export type BatchPayoutSummary = {
  batchId: string;
  batchName: string;
  coachName: string;
  totalSessions: number;
  totalPayout: number;
};

export async function getAdminPayoutSummary(monthString: string): Promise<BatchPayoutSummary[]> {
  await requireRole([Role.ADMIN]);

  const { startDate, endDate } = getAsiaKolkataMonthBoundaries(monthString);

  const logs = await prisma.classLog.findMany({
    where: {
      date: {
        gte: startDate,
        lte: endDate,
      },
    },
    include: {
      coach: {
        include: {
          user: true,
        },
      },
      batch: {
        include: {
          coach: {
            include: {
              user: true,
            },
          },
        },
      },
    },
  });

  const batchMap = new Map<string, BatchPayoutSummary>();

  for (const log of logs) {
    if (!batchMap.has(log.batchId)) {
      // Prioritize permanent batch lead coach; fallback to session coach if batch has no coach
      const batchLeadCoachName = log.batch.coach?.user?.name ?? log.coach.user.name;

      batchMap.set(log.batchId, {
        batchId: log.batchId,
        batchName: log.batch.name,
        coachName: batchLeadCoachName,
        totalSessions: 0,
        totalPayout: 0,
      });
    }

    const summary = batchMap.get(log.batchId)!;
    summary.totalSessions += 1;
    summary.totalPayout += log.payoutAmount;
  }

  return Array.from(batchMap.values()).sort((a, b) => b.totalPayout - a.totalPayout);
}

export async function getBatchClassLogs(batchId: string, monthString: string) {
  await requireRole([Role.ADMIN]);

  const { startDate, endDate } = getAsiaKolkataMonthBoundaries(monthString);

  return await prisma.classLog.findMany({
    where: {
      batchId,
      date: {
        gte: startDate,
        lte: endDate,
      },
    },
    include: {
      attendance: true,
      coach: {
        include: {
          user: {
            select: { name: true },
          },
        },
      },
    },
    orderBy: {
      date: "asc",
    },
  });
}

export type CoachPayoutSummary = {
  coachId: string;
  coachName: string;
  employmentType: string;
  tdsApplicable: boolean;
  totalSessions: number;
  grossPayout: number;
  totalPenalties: number;
  totalAdjustments: number;
  tdsAmount: number;
  netPayout: number;
  batches: {
    batchId: string;
    batchName: string;
    sessions: number;
    payout: number;
    penalties: number;
  }[];
  adjustments: {
    id: string;
    type: string;
    amount: number;
    reason: string;
  }[];
};

export async function getCoachPayoutSummary(monthString: string): Promise<CoachPayoutSummary[]> {
  await requireRole([Role.ADMIN]);

  const { startDate, endDate } = getAsiaKolkataMonthBoundaries(monthString);

  const regularLogs = await prisma.classLog.findMany({
    where: { date: { gte: startDate, lte: endDate } },
    select: { coachProfileId: true, batchId: true, batch: { select: { name: true } },
      payoutAmount: true, penaltyAmount: true, penaltyWaived: true },
  });
  const logs = [...regularLogs.map(log => ({...log, sessions: 1})), ...await sessionTotals(startDate, endDate)];

  const coaches = await prisma.coachProfile.findMany({
    where: { id: { in: [...new Set(logs.map(l => l.coachProfileId))] } },
    select: {
      id: true, employmentType: true, tdsApplicable: true, user: { select: { name: true } },
      payoutAdjustments: { where: { month: monthString } },
    },
  });

  const coachMap = new Map<string, CoachPayoutSummary>();
  const byId = new Map(coaches.map(c => [c.id, c]));

  for (const log of logs) {
    const coachProfile = byId.get(log.coachProfileId);
    if (!coachProfile) continue;

    if (!coachMap.has(log.coachProfileId)) {
      coachMap.set(log.coachProfileId, {
        coachId: log.coachProfileId,
        coachName: coachProfile.user.name,
        employmentType: coachProfile.employmentType,
        tdsApplicable: coachProfile.tdsApplicable,
        totalSessions: 0,
        grossPayout: 0,
        totalPenalties: 0,
        totalAdjustments: 0,
        tdsAmount: 0,
        netPayout: 0,
        batches: [],
        adjustments: coachProfile.payoutAdjustments.map(a => ({
          id: a.id,
          type: a.type,
          amount: a.amount,
          reason: a.reason,
        })),
      });
    }

    const summary = coachMap.get(log.coachProfileId)!;
    summary.totalSessions += log.sessions;
    summary.grossPayout += log.payoutAmount;

    const penalty = log.penaltyWaived ? 0 : (log.penaltyAmount ?? 0);
    summary.totalPenalties += penalty;

    // Batch breakdown
    const batchEntry = summary.batches.find(b => b.batchId === log.batchId);
    if (batchEntry) {
      batchEntry.sessions += log.sessions;
      batchEntry.payout += log.payoutAmount;
      batchEntry.penalties += penalty;
    } else {
      summary.batches.push({
        batchId: log.batchId,
        batchName: log.batch.name,
        sessions: log.sessions,
        payout: log.payoutAmount,
        penalties: penalty,
      });
    }
  }

  // Post-process: add adjustments and calculate TDS + net
  for (const summary of coachMap.values()) {
    summary.totalAdjustments = summary.adjustments.reduce((acc, a) => acc + a.amount, 0);
    const beforeTds = summary.grossPayout - summary.totalPenalties + summary.totalAdjustments;
    summary.tdsAmount = summary.tdsApplicable ? Math.round(beforeTds * 0.1) : 0;
    summary.netPayout = beforeTds - summary.tdsAmount;
  }


  return Array.from(coachMap.values()).sort((a, b) => b.grossPayout - a.grossPayout);
}

// ─── Employee / Freelancer Payout Summary ─────────────────────────────────────
export type EmployeePayoutSummary = {
  employeeId: string;
  name: string;
  jobRole: string;
  employmentMode: string;
  employeeType: string;
  tdsApplicable: boolean;
  fixedSalary: number;
  projectRate: number;
  presentDays: number;
  absentDays: number;
  halfDays: number;
  overtimeBonus: number;
  totalIncentives: number;
  incentives: { id: string; type: string; amount: number; reason: string }[];
  grossPayout: number;
  tdsAmount: number;
  netPayout: number;
};

export async function getEmployeePayoutSummary(monthString: string): Promise<EmployeePayoutSummary[]> {
  await requireRole([Role.ADMIN]);

  const { startDate, endDate } = getAsiaKolkataMonthBoundaries(monthString);

  const employees = await prisma.employeeProfile.findMany({
    where: { isActive: true },
    include: {
      attendance: { where: { date: { gte: startDate, lte: endDate } } },
      incentives: { where: { month: monthString } },
    },
    orderBy: { name: "asc" },
  });

  return employees.map(emp => {
    const present = emp.attendance.filter(a => a.status === "PRESENT").length;
    const absent = emp.attendance.filter(a => a.status === "ABSENT").length;
    const halfDay = emp.attendance.filter(a => a.status === "HALF_DAY").length;
    const overtimeBonus = emp.attendance.reduce((acc, a) => acc + a.overtimeBonus, 0);
    const totalIncentives = emp.incentives.reduce((acc, i) => acc + i.amount, 0);
    const grossPayout = emp.fixedSalary + overtimeBonus + totalIncentives;
    const tdsAmount = emp.tdsApplicable ? Math.round(grossPayout * 0.1) : 0;
    const netPayout = grossPayout - tdsAmount;

    return {
      employeeId: emp.id,
      name: emp.name,
      jobRole: emp.jobRole,
      employmentMode: emp.employmentMode,
      employeeType: emp.employeeType,
      tdsApplicable: emp.tdsApplicable,
      fixedSalary: emp.fixedSalary,
      projectRate: emp.projectRate,
      presentDays: present,
      absentDays: absent,
      halfDays: halfDay,
      overtimeBonus,
      totalIncentives,
      incentives: emp.incentives.map(i => ({
        id: i.id, type: i.type, amount: i.amount, reason: i.reason,
      })),
      grossPayout,
      tdsAmount,
      netPayout,
    };
  });
}

// ─── Mark Payouts as Processed ────────────────────────────────────────────────
export async function markPayoutsProcessed(monthString: string) {
  await requireRole([Role.ADMIN]);

  const coachPayouts = await getCoachPayoutSummary(monthString);
  const activeCoaches = coachPayouts.filter(c => c.netPayout > 0);

  let notifiedCount = 0;

  for (const coach of activeCoaches) {
    const cp = await prisma.coachProfile.findUnique({
      where: { id: coach.coachId },
      select: { userId: true },
    });

    if (cp?.userId) {
      await createNotification({
        recipientId: cp.userId,
        type: NotificationType.PAYOUT_PROCESSED,
        title: "💰 Payout Processed",
        message: `Your payout of ₹${coach.netPayout.toLocaleString()} for ${monthString} has been processed.`,
        eventKey: `PAYOUT_PROCESSED:${coach.coachId}:${monthString}`,
        priority: NotifPriority.HIGH,
        href: `/teacher/dashboard`, 
      });
      notifiedCount++;
    }
  }

  return { success: true, notifiedCount };
}

