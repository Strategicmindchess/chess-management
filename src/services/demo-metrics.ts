import { prisma } from "@/lib/prisma";
import type { dateRange } from "@/lib/session-rules";

export async function demoMetrics(
  range: ReturnType<typeof dateRange>,
  coach: string,
) {
  const [counts] = await prisma.$queryRaw<Record<string, bigint>[]>`
    SELECT count(*) AS "Scheduled",
      count("completedAt") FILTER (WHERE connection IS DISTINCT FROM 'DEMO_NOT_HELD') AS "Conducted",
      count(*) FILTER (WHERE connection = 'DEMO_NOT_HELD' OR ("completedAt" IS NULL AND "scheduledAt" < ${new Date()})) AS "Not conducted",
      count(*) FILTER (WHERE connection = 'HELD_NOT_CONNECTED') AS "Held but not connected",
      count(*) FILTER (WHERE connection = 'CONNECTED') AS "Connected",
      count(*) FILTER (WHERE "completedAt" IS NOT NULL AND (connection IS NULL OR connection NOT IN ('CONNECTED','DEMO_NOT_HELD'))) AS "Unconnected",
      count(*) FILTER (WHERE conversion = 'CONVERTED') AS "Converted",
      count(*) FILTER (WHERE conversion = 'NOT_CONVERTED') AS "Not converted"
    FROM "PortalSession" s JOIN "coach_profiles" c ON c.id=s."coachId" JOIN users u ON u.id=c."userId"
    WHERE kind='DEMO' AND (${coach} = '' OR u.email=${coach})
      AND "scheduledAt" >= ${range?.gte ?? new Date("0001-01-01")}
      AND "scheduledAt" < ${range?.lt ?? new Date("9999-12-31")}`;
  return counts;
}
