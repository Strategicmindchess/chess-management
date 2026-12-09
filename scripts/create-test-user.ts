import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import bcrypt from 'bcryptjs';
import 'dotenv/config';

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

const EMAIL = 'aryan.sharma@smc.test';
const PASSWORD = 'Aryan@2026';
const NAME = 'Aryan Sharma';

async function main() {
  const batch = await prisma.batch.findFirst({
    where: { isActive: true },
    orderBy: { createdAt: 'desc' },
    select: { id: true, name: true, code: true },
  });

  if (!batch) {
    console.error('No active batch found. Create one first.');
    process.exit(1);
  }

  console.log('Using batch:', batch);

  await prisma.user.deleteMany({ where: { email: EMAIL } });

  const passwordHash = await bcrypt.hash(PASSWORD, 10);

  const user = await prisma.user.create({
    data: {
      name: NAME,
      email: EMAIL,
      passwordHash,
      role: 'STUDENT',
      emailVerified: true,
      isActive: true,
      studentProfile: { create: {} },
    },
    include: { studentProfile: true },
  });

  if (!user.studentProfile) throw new Error('StudentProfile creation failed');

  await prisma.batchStudent.create({
    data: { batchId: batch.id, studentProfileId: user.studentProfile.id },
  });

  console.log('\n✅ Test user created & enrolled in batch:');
  console.log('   Email:    ', EMAIL);
  console.log('   Password: ', PASSWORD);
  console.log('   Batch:    ', batch.name, '(' + batch.code + ')');
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
