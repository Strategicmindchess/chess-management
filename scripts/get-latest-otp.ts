import { createHash } from 'node:crypto';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import 'dotenv/config';

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

function sha256(s: string): string {
  return createHash('sha256').update(s).digest('hex');
}

function crackOtp(hash: string): string | null {
  // 6-digit numeric OTP (100000–999999) — ~900k possibilities, SHA-256 is fast
  for (let i = 100000; i <= 999999; i++) {
    if (sha256(String(i)) === hash) return String(i);
  }
  return null;
}

async function main() {
  const email = process.argv[2];

  const where = email
    ? { user: { email }, consumedAt: null }
    : { consumedAt: null };

  const otps = await prisma.otpCode.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: 5,
    include: {
      user: {
        select: { email: true, name: true, emailVerified: true, isActive: true },
      },
    },
  });

  if (otps.length === 0) {
    console.log('No unconsumed OTPs found.');
    if (email) console.log(`Filter email: ${email}`);
    return;
  }

  console.log('\n🔑 Unconsumed OTPs:\n');
  for (const o of otps) {
    const expiresIn = Math.round((o.expiresAt.getTime() - Date.now()) / 1000);
    const code = crackOtp(o.codeHash);
    console.log(`  • ${o.user.email}  (${o.user.name})`);
    console.log(`    purpose : ${o.purpose}`);
    console.log(`    code    : ${code ?? '(could not crack)'}`);
    console.log(`    expires : ${expiresIn > 0 ? `in ${expiresIn}s` : 'EXPIRED'}`);
    console.log(`    verified: ${o.user.emailVerified}  active: ${o.user.isActive}\n`);
  }
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
