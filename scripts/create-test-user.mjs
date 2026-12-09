import { PrismaClient } from '../src/generated/prisma/client/index.js';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const EMAIL = 'teststudent@smc.test';
const PASSWORD = 'Test@1234';
const NAME = 'Test Student';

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
