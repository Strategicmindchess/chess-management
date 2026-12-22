import { NextResponse } from 'next/server';
import { chessFetchQueue, logCleanupQueue, attendanceSummaryQueue, assignmentSummaryQueue } from '@/workers/leaderboard.queues';
import { prisma } from '@/lib/prisma';
import { logger } from '@/lib/logger';
import { JOB_NAMES } from '@/lib/leaderboard-config';
import { startOfWeek, endOfWeek, startOfMonth, endOfMonth } from 'date-fns';
import { toDate } from 'date-fns-tz';
import { canRunCron } from '@/lib/api-access';
import { withLogging } from "../../../../lib/api-logger";

const TIMEZONE = 'Asia/Kolkata';
export let GET = withLogging(async function(req: Request) {
    if (!(await canRunCron(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
    // 1. Queue fetch jobs for ALL students for WEEKLY and MONTHLY periods
    const activeStudents = await prisma.user.findMany({
      where: { role: 'STUDENT', isActive: true },
      select: { studentProfile: { select: { id: true, chessComId: true, lichessId: true } } },
    });

    const now = toDate(new Date(), { timeZone: TIMEZONE });

    const wStart = startOfWeek(now, { weekStartsOn: 1 }).toISOString();
    const wEnd = endOfWeek(now, { weekStartsOn: 1 }).toISOString();
    const mStart = startOfMonth(now).toISOString();
    const mEnd = endOfMonth(now).toISOString();

    const fetchJobs = [];
    for (const u of activeStudents) {
      if (!u.studentProfile) continue;
      const p = u.studentProfile;
      if (!p.chessComId && !p.lichessId) continue;
      
      // Push weekly fetch
      fetchJobs.push({
        name: JOB_NAMES.FETCH_STUDENT,
        data: {
          studentProfileId: p.id,
          chessComUsername: p.chessComId,
          lichessUsername: p.lichessId,
          periodType: 'WEEKLY' as const,
          periodStart: wStart,
          periodEnd: wEnd,
        },
      });
      // Push monthly fetch
      fetchJobs.push({
        name: JOB_NAMES.FETCH_STUDENT,
        data: {
          studentProfileId: p.id,
          chessComUsername: p.chessComId,
          lichessUsername: p.lichessId,
          periodType: 'MONTHLY' as const,
          periodStart: mStart,
          periodEnd: mEnd,
        },
      });
    }

    await chessFetchQueue.addBulk(fetchJobs);
    logger.info(`[Cron:Daily] Queued ${fetchJobs.length} chess-fetch jobs`);

    // 2. Queue attendance and assignment summaries
    await attendanceSummaryQueue.add(JOB_NAMES.CALC_ATTENDANCE, {
      periodType: 'WEEKLY',
      periodStart: wStart,
      periodEnd: wEnd,
    });
    await attendanceSummaryQueue.add(JOB_NAMES.CALC_ATTENDANCE, {
      periodType: 'MONTHLY',
      periodStart: mStart,
      periodEnd: mEnd,
    });
    await assignmentSummaryQueue.add(JOB_NAMES.CALC_ASSIGNMENT, {
      periodType: 'WEEKLY',
      periodStart: wStart,
      periodEnd: wEnd,
    });
    await assignmentSummaryQueue.add(JOB_NAMES.CALC_ASSIGNMENT, {
      periodType: 'MONTHLY',
      periodStart: mStart,
      periodEnd: mEnd,
    });
    logger.info(`[Cron:Daily] Queued attendance & assignment summaries`);

    // 3. Queue log cleanup
    await logCleanupQueue.add(JOB_NAMES.PURGE_OLD_LOGS, {});
    logger.info(`[Cron:Daily] Queued log cleanup job`);

    // 4. Queue WhatsApp class reminders for tomorrow
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    tomorrow.setHours(0, 0, 0, 0);
    const tomorrowEnd = new Date(tomorrow);
    tomorrowEnd.setHours(23, 59, 59, 999);

    const tomorrowClasses = await prisma.classInstance.findMany({
      where: {
        status: 'SCHEDULED',
        date: { gte: tomorrow, lte: tomorrowEnd },
      },
      select: { id: true },
    });

    const { sendNotification } = await import('@/lib/whatsapp-notifications');
    for (const ci of tomorrowClasses) {
      await sendNotification({ type: 'CLASS_REMINDER', refId: ci.id });
    }
    logger.info(`[Cron:Daily] Queued ${tomorrowClasses.length} WhatsApp class reminders`);

    return NextResponse.json({
      success: true,
      queuedFetches: fetchJobs.length,
      classReminders: tomorrowClasses.length,
      summariesQueued: true,
    });
    } catch (error: any) {
    logger.error({ error: error.message }, '[Cron:Daily] Failed to queue daily jobs');
    return NextResponse.json({ error: error.message }, { status: 500 });
    }
    });
