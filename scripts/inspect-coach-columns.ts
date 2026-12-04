import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import "dotenv/config";

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

async function inspect(table: string, legacy: string, current: string) {
  console.log(`\n── ${table}  ( ${legacy}  vs  ${current} ) ──`);

  const total = await prisma.$queryRawUnsafe<{ n: bigint }[]>(
    `SELECT COUNT(*)::bigint AS n FROM "${table}"`,
  );
  console.log(`  total rows                       : ${total[0].n}`);

  const legacyNotNull = await prisma.$queryRawUnsafe<{ n: bigint }[]>(
    `SELECT COUNT(*)::bigint AS n FROM "${table}" WHERE "${legacy}" IS NOT NULL`,
  );
  console.log(`  "${legacy}" NOT NULL  : ${legacyNotNull[0].n}`);

  const currentNotNull = await prisma.$queryRawUnsafe<{ n: bigint }[]>(
    `SELECT COUNT(*)::bigint AS n FROM "${table}" WHERE "${current}" IS NOT NULL`,
  );
  console.log(`  "${current}" NOT NULL             : ${currentNotNull[0].n}`);

  const bothFilled = await prisma.$queryRawUnsafe<{ n: bigint }[]>(
    `SELECT COUNT(*)::bigint AS n FROM "${table}" WHERE "${legacy}" IS NOT NULL AND "${current}" IS NOT NULL`,
  );
  console.log(`  both filled                      : ${bothFilled[0].n}`);

  const bothFilledDiffer = await prisma.$queryRawUnsafe<{ n: bigint }[]>(
    `SELECT COUNT(*)::bigint AS n FROM "${table}"
     WHERE "${legacy}" IS NOT NULL AND "${current}" IS NOT NULL
       AND "${legacy}"::text <> "${current}"::text`,
  );
  console.log(`  both filled but values DIFFER    : ${bothFilledDiffer[0].n}`);

  const onlyLegacy = await prisma.$queryRawUnsafe<{ n: bigint }[]>(
    `SELECT COUNT(*)::bigint AS n FROM "${table}"
     WHERE "${legacy}" IS NOT NULL AND "${current}" IS NULL`,
  );
  console.log(`  only legacy filled (needs copy)  : ${onlyLegacy[0].n}`);
}

async function main() {
  await inspect("class_instances", "class_instance_coach", "coachProfileId");
  await inspect("class_instances", "coachPay", "coach_pay");
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
