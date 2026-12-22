import { NextResponse } from 'next/server';
import { leaderboardCalcQueue, attendanceSummaryQueue, assignmentSummaryQueue } from '@/workers/leaderboard.queues';
import { logger } from '@/lib/logger';
import { JOB_NAMES } from '@/lib/leaderboard-config';
import { startOfWeek, endOfWeek } from 'date-fns';
import { toDate } from 'date-fns-tz';
import { canRunCron } from '@/lib/api-access';
import { withLogging } from "../../../../lib/api-logger";

const TIMEZONE = 'Asia/Kolkata';
export let GET = withLogging(async function(req: Request) {
    if (!(await canRunCron(req))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
    const now = toDate(new Date(), { timeZone: TIMEZONE });
    const wStart = startOfWeek(now, { weekStartsOn: 1 }).toISOString();
    const wEnd = endOfWeek(now, { weekStartsOn: 1 }).toISOString();

    await attendanceSummaryQueue.add(JOB_NAMES.CALC_ATTENDANCE, {
      periodType: 'WEEKLY',
      periodStart: wStart,
      periodEnd: wEnd,
    });

    await assignmentSummaryQueue.add(JOB_NAMES.CALC_ASSIGNMENT, {
      periodType: 'WEEKLY',
      periodStart: wStart,
      periodEnd: wEnd,
    });

    await leaderboardCalcQueue.add(JOB_NAMES.CALC_LEADERBOARD, {
      periodType: 'WEEKLY',
      periodStart: wStart,
      periodEnd: wEnd,
    });

    logger.info(`[Cron:Weekly] Queued weekly leaderboard calculation`);

    return NextResponse.json({ success: true, message: 'Weekly leaderboard calculation queued' });
    } catch (error: any) {
    logger.error({ error: error.message }, '[Cron:Weekly] Failed to queue weekly calculation');
    return NextResponse.json({ error: error.message }, { status: 500 });
    }
    });
