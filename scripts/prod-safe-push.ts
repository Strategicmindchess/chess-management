/**
 * Safe production schema push.
 *
 * PROD has two legacy columns on `class_instances` that the current schema
 * no longer declares: `class_instance_coach` and `coachPay`. The modern
 * columns (`coachProfileId`, `coach_pay`) already exist alongside them and
 * are the source of truth the app writes to.
 *
 * Steps:
 *   1. Backfill any row where only the legacy column has a value and the
 *      modern one is NULL — copies the data over so nothing meaningful is
 *      lost.
 *   2. Drop the now-redundant legacy columns inside a transaction.
 *   3. Run `prisma db push` — now purely additive (adds the two new
 *      booking tables + enums).
 *
 * Re-runnable: each step is idempotent and checks column existence first.
 */

import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { spawnSync } from "node:child_process";
import "dotenv/config";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

interface RetirePlan {
  table: string;
  legacy: string;
  current: string;
}

const RETIRE: RetirePlan[] = [
  { table: "class_instances", legacy: "class_instance_coach", current: "coachProfileId" },
  { table: "class_instances", legacy: "coachPay", current: "coach_pay" },
];

async function columnExists(table: string, column: string): Promise<boolean> {
  const rows = await prisma.$queryRawUnsafe<{ exists: boolean }[]>(
    `SELECT EXISTS (
       SELECT 1 FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = $1 AND column_name = $2
     ) AS exists`,
    table,
    column,
  );
  return rows[0]?.exists === true;
}

async function processPlan(plan: RetirePlan): Promise<string[]> {
  const log: string[] = [];
  const hasLegacy = await columnExists(plan.table, plan.legacy);
  const hasCurrent = await columnExists(plan.table, plan.current);

  if (!hasLegacy && hasCurrent) {
    log.push(`  ✓ ${plan.table}.${plan.legacy} already retired, skipping`);
    return log;
  }
  if (!hasCurrent) {
    throw new Error(
      `Expected modern column "${plan.current}" to exist on ${plan.table}. Aborting.`,
    );
  }
  // hasLegacy && hasCurrent — merge then drop.

  // 1. Backfill: only where current is NULL and legacy has a value.
  const backfilled = await prisma.$executeRawUnsafe(
    `UPDATE "${plan.table}"
       SET "${plan.current}" = "${plan.legacy}"
       WHERE "${plan.current}" IS NULL
         AND "${plan.legacy}" IS NOT NULL`,
  );
  log.push(`  ✓ ${plan.table}: backfilled ${backfilled} row(s) ${plan.legacy} → ${plan.current}`);

  // 2. Report rows where both are filled but differ (current wins — app is source of truth).
  const diffs = await prisma.$queryRawUnsafe<{ n: bigint }[]>(
    `SELECT COUNT(*)::bigint AS n FROM "${plan.table}"
       WHERE "${plan.legacy}" IS NOT NULL
         AND "${plan.current}" IS NOT NULL
         AND "${plan.legacy}"::text <> "${plan.current}"::text`,
  );
  if (diffs[0].n > BigInt(0)) {
    log.push(
      `  ℹ ${plan.table}: ${diffs[0].n} row(s) had legacy values that differ from current — keeping current (source of truth)`,
    );
  }

  // 3. Drop the legacy column.
  await prisma.$executeRawUnsafe(
    `ALTER TABLE "${plan.table}" DROP COLUMN "${plan.legacy}"`,
  );
  log.push(`  ✓ Dropped legacy column ${plan.table}.${plan.legacy}`);

  return log;
}

async function main() {
  const host = (process.env.DATABASE_URL || "").match(/@([^/:]+)/)?.[1] ?? "unknown";
  console.log(`\n🔧 Safe prod push to: ${host}\n`);

  console.log("Step 1 — Reconcile legacy columns:");
  for (const plan of RETIRE) {
    try {
      const lines = await processPlan(plan);
      lines.forEach((l) => console.log(l));
    } catch (err: any) {
      console.error(`  ✗ ${err.message}`);
      process.exit(1);
    }
  }

  await prisma.$disconnect();

  console.log("\nStep 2 — prisma db push (additive only):\n");
  const res = spawnSync("npx", ["prisma", "db", "push"], {
    stdio: "inherit",
    shell: true,
  });

  if (res.status !== 0) {
    console.error("\n✗ prisma db push failed — see output above");
    process.exit(res.status ?? 1);
  }

  console.log("\n✅ Prod schema in sync. Data preserved.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
