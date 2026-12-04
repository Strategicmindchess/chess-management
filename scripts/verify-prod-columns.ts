/**
 * READ-ONLY verification of the class_instances columns on PROD.
 * Prints a full picture of column existence, row counts, and recent
 * activity so we can confirm the two legacy columns are truly dead
 * before dropping them.
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import "dotenv/config";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

async function main() {
  const host = (process.env.DATABASE_URL || "").match(/@([^/:]+)/)?.[1] ?? "?";
  console.log(`\n🔎 Connected to: ${host}\n`);

  // 1. Which columns actually exist on class_instances?
  const cols = await prisma.$queryRawUnsafe<{ column_name: string; data_type: string; is_nullable: string }[]>(
    `SELECT column_name, data_type, is_nullable
       FROM information_schema.columns
       WHERE table_schema = 'public' AND table_name = 'class_instances'
       ORDER BY ordinal_position`,
  );
  console.log("── class_instances columns ──");
  for (const c of cols) {
    const marker =
      c.column_name === "class_instance_coach" || c.column_name === "coachPay"
        ? "  💀 LEGACY"
        : c.column_name === "coachProfileId" || c.column_name === "coach_pay"
          ? "  ✅ ACTIVE"
          : "";
    console.log(`  ${c.column_name.padEnd(28)} ${c.data_type.padEnd(28)} nullable=${c.is_nullable}${marker}`);
  }

  // 2. Recent writes to each column — any row updated in the last 30 days
  //    that still has a non-null legacy value?  If the legacy column were
  //    being written to, there'd be "recent" rows with values in it.
  const since = new Date();
  since.setDate(since.getDate() - 30);

  console.log("\n── Recent activity (updatedAt >= 30 days ago) ──");
  const legacyCoachRecent = await prisma.$queryRawUnsafe<{ n: bigint }[]>(
    `SELECT COUNT(*)::bigint AS n FROM class_instances
       WHERE "class_instance_coach" IS NOT NULL AND "updatedAt" >= $1`,
    since,
  );
  console.log(`  rows updated in last 30d with class_instance_coach NOT NULL: ${legacyCoachRecent[0].n}`);

  const legacyPayRecent = await prisma.$queryRawUnsafe<{ n: bigint }[]>(
    `SELECT COUNT(*)::bigint AS n FROM class_instances
       WHERE "coachPay" IS NOT NULL AND "updatedAt" >= $1`,
    since,
  );
  console.log(`  rows updated in last 30d with coachPay NOT NULL           : ${legacyPayRecent[0].n}`);

  const activeCoachRecent = await prisma.$queryRawUnsafe<{ n: bigint }[]>(
    `SELECT COUNT(*)::bigint AS n FROM class_instances
       WHERE "coachProfileId" IS NOT NULL AND "updatedAt" >= $1`,
    since,
  );
  console.log(`  rows updated in last 30d with coachProfileId NOT NULL     : ${activeCoachRecent[0].n}`);

  const activePayRecent = await prisma.$queryRawUnsafe<{ n: bigint }[]>(
    `SELECT COUNT(*)::bigint AS n FROM class_instances
       WHERE "coach_pay" IS NOT NULL AND "updatedAt" >= $1`,
    since,
  );
  console.log(`  rows updated in last 30d with coach_pay NOT NULL          : ${activePayRecent[0].n}`);

  // 3. Fresh rows in last 7 days — do they even have legacy values?
  const since7 = new Date();
  since7.setDate(since7.getDate() - 7);

  console.log("\n── Rows CREATED in last 7 days ──");
  const freshTotal = await prisma.$queryRawUnsafe<{ n: bigint }[]>(
    `SELECT COUNT(*)::bigint AS n FROM class_instances WHERE "createdAt" >= $1`,
    since7,
  );
  console.log(`  total newly created rows                       : ${freshTotal[0].n}`);

  const freshLegacyCoach = await prisma.$queryRawUnsafe<{ n: bigint }[]>(
    `SELECT COUNT(*)::bigint AS n FROM class_instances
       WHERE "createdAt" >= $1 AND "class_instance_coach" IS NOT NULL`,
    since7,
  );
  console.log(`  newly created with class_instance_coach filled : ${freshLegacyCoach[0].n}  (expect 0)`);

  const freshLegacyPay = await prisma.$queryRawUnsafe<{ n: bigint }[]>(
    `SELECT COUNT(*)::bigint AS n FROM class_instances
       WHERE "createdAt" >= $1 AND "coachPay" IS NOT NULL`,
    since7,
  );
  console.log(`  newly created with coachPay filled             : ${freshLegacyPay[0].n}  (expect 0)`);

  const freshActiveCoach = await prisma.$queryRawUnsafe<{ n: bigint }[]>(
    `SELECT COUNT(*)::bigint AS n FROM class_instances
       WHERE "createdAt" >= $1 AND "coachProfileId" IS NOT NULL`,
    since7,
  );
  console.log(`  newly created with coachProfileId filled       : ${freshActiveCoach[0].n}`);

  const freshActivePay = await prisma.$queryRawUnsafe<{ n: bigint }[]>(
    `SELECT COUNT(*)::bigint AS n FROM class_instances
       WHERE "createdAt" >= $1 AND "coach_pay" IS NOT NULL`,
    since7,
  );
  console.log(`  newly created with coach_pay filled            : ${freshActivePay[0].n}`);

  console.log("\n── Conclusion ──");
  if (freshLegacyCoach[0].n === BigInt(0) && freshLegacyPay[0].n === BigInt(0)) {
    console.log("  ✅ Legacy columns receive NO new writes — app no longer uses them.");
    console.log("     Safe to drop. Feature (per-instance coach/pay override) runs on");
    console.log('     the active columns ("coachProfileId" and "coach_pay").');
  } else {
    console.log("  ⚠️  Legacy columns still receive writes — do NOT drop yet. Investigate.");
  }
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
