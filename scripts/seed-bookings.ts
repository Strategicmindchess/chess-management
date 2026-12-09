import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import 'dotenv/config';

const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL! });
const prisma = new PrismaClient({ adapter });

const demoRows = [
  {
    fullName: 'Aarav Mehta',
    chessLevel: 'BEGINNER' as const,
    chessComRating: 850,
    fideRating: null,
    dob: '2015-04-12',
    city: 'Jhansi',
    contactNumber: '+91 98765 11111',
    whatsappNumber: '+91 98765 11111',
    email: 'aarav.mehta@gmail.com',
    status: 'PENDING' as const,
  },
  {
    fullName: 'Priya Sharma',
    chessLevel: 'INTERMEDIATE' as const,
    chessComRating: 1420,
    fideRating: 1250,
    dob: '2012-08-30',
    city: 'Lucknow',
    contactNumber: '+91 98765 22222',
    whatsappNumber: '+91 98765 22222',
    email: 'priya.sharma@gmail.com',
    status: 'CONTACTED' as const,
    adminNote: 'Called on 3 Dec — interested in weekend batch.',
  },
  {
    fullName: 'Rohan Verma',
    chessLevel: 'ADVANCED' as const,
    chessComRating: 1980,
    fideRating: 1820,
    dob: '2008-01-14',
    city: 'Delhi',
    contactNumber: '+91 98765 33333',
    whatsappNumber: '+91 98765 33333',
    email: 'rohan.verma@outlook.com',
    status: 'SCHEDULED' as const,
    adminNote: 'Demo scheduled for 8 Dec, 6 PM with Coach Arjun.',
  },
  {
    fullName: 'Ishita Kapoor',
    chessLevel: 'BEGINNER' as const,
    chessComRating: null,
    fideRating: null,
    dob: '2016-11-02',
    city: 'Mumbai',
    contactNumber: '+91 98765 44444',
    whatsappNumber: '+91 98765 44444',
    email: 'ishita.kapoor@gmail.com',
    status: 'COMPLETED' as const,
    adminNote: 'Demo done. Parent wants to enroll. Sent fee structure.',
  },
  {
    fullName: 'Kabir Nair',
    chessLevel: 'INTERMEDIATE' as const,
    chessComRating: 1560,
    fideRating: 1400,
    dob: '2011-06-18',
    city: 'Bangalore',
    contactNumber: '+91 98765 55555',
    whatsappNumber: '+91 98765 55555',
    email: 'kabir.nair@gmail.com',
    status: 'CANCELLED' as const,
    adminNote: 'Parent canceled — already taking classes elsewhere.',
  },
  {
    fullName: 'Ananya Reddy',
    chessLevel: 'BEGINNER' as const,
    chessComRating: 720,
    fideRating: null,
    dob: '2014-09-25',
    city: 'Hyderabad',
    contactNumber: '+91 98765 66666',
    whatsappNumber: '+91 98765 66666',
    email: 'ananya.reddy@yahoo.com',
    status: 'PENDING' as const,
  },
];

const masterclassRows = [
  {
    fullName: 'Vihaan Patel',
    chessLevel: 'ADVANCED' as const,
    chessComRating: 2150,
    fideRating: 2020,
    dob: '2006-05-10',
    city: 'Ahmedabad',
    contactNumber: '+91 99887 11111',
    whatsappNumber: '+91 99887 11111',
    email: 'vihaan.patel@gmail.com',
    preferredTopic: 'Endgame principles — rook vs rook endings',
    status: 'PENDING' as const,
  },
  {
    fullName: 'Sara Khan',
    chessLevel: 'INTERMEDIATE' as const,
    chessComRating: 1680,
    fideRating: 1500,
    dob: '2010-02-20',
    city: 'Kolkata',
    contactNumber: '+91 99887 22222',
    whatsappNumber: '+91 99887 22222',
    email: 'sara.khan@gmail.com',
    preferredTopic: 'Attacking the uncastled king',
    status: 'CONTACTED' as const,
    adminNote: 'Will confirm time slot by tomorrow.',
  },
  {
    fullName: 'Arjun Iyer',
    chessLevel: 'ADVANCED' as const,
    chessComRating: 2300,
    fideRating: 2180,
    dob: '2005-12-07',
    city: 'Chennai',
    contactNumber: '+91 99887 33333',
    whatsappNumber: '+91 99887 33333',
    email: 'arjun.iyer@outlook.com',
    preferredTopic: 'Sicilian Najdorf — Black repertoire',
    status: 'SCHEDULED' as const,
    adminNote: 'Scheduled for 10 Dec, 7 PM with Head Coach.',
  },
  {
    fullName: 'Meera Joshi',
    chessLevel: 'BEGINNER' as const,
    chessComRating: 980,
    fideRating: null,
    dob: '2013-07-14',
    city: 'Pune',
    contactNumber: '+91 99887 44444',
    whatsappNumber: '+91 99887 44444',
    email: 'meera.joshi@gmail.com',
    preferredTopic: null,
    status: 'COMPLETED' as const,
    adminNote: 'Session completed. Follow-up: wants weekly plan.',
  },
  {
    fullName: 'Dev Anand',
    chessLevel: 'INTERMEDIATE' as const,
    chessComRating: 1450,
    fideRating: null,
    dob: '2011-03-28',
    city: 'Jaipur',
    contactNumber: '+91 99887 55555',
    whatsappNumber: '+91 99887 55555',
    email: 'dev.anand@gmail.com',
    preferredTopic: "Opening preparation — Queen's Gambit as White",
    status: 'PENDING' as const,
  },
];

async function main() {
  // Need a user to attach bookings to (member or student). Use the test user
  // we created earlier if present, otherwise the first STUDENT.
  const user =
    (await prisma.user.findUnique({ where: { email: 'aryan.sharma@smc.test' } })) ??
    (await prisma.user.findFirst({ where: { role: 'STUDENT' } }));

  if (!user) {
    console.error('No STUDENT user found to attach bookings to.');
    process.exit(1);
  }

  // Wipe seeded test bookings first so re-running is safe
  await prisma.demoBooking.deleteMany({
    where: { email: { in: demoRows.map((r) => r.email) } },
  });
  await prisma.masterclassBooking.deleteMany({
    where: { email: { in: masterclassRows.map((r) => r.email) } },
  });

  // Seed demo bookings
  for (const r of demoRows) {
    await prisma.demoBooking.create({
      data: {
        userId: user.id,
        fullName: r.fullName,
        chessLevel: r.chessLevel,
        chessComRating: r.chessComRating,
        fideRating: r.fideRating,
        dateOfBirth: new Date(r.dob),
        city: r.city,
        contactNumber: r.contactNumber,
        whatsappNumber: r.whatsappNumber,
        email: r.email,
        status: r.status,
        adminNote: (r as any).adminNote ?? null,
      },
    });
  }

  for (const r of masterclassRows) {
    await prisma.masterclassBooking.create({
      data: {
        userId: user.id,
        fullName: r.fullName,
        chessLevel: r.chessLevel,
        chessComRating: r.chessComRating,
        fideRating: r.fideRating,
        dateOfBirth: new Date(r.dob),
        city: r.city,
        contactNumber: r.contactNumber,
        whatsappNumber: r.whatsappNumber,
        email: r.email,
        preferredTopic: r.preferredTopic,
        status: r.status,
        adminNote: (r as any).adminNote ?? null,
      },
    });
  }

  console.log(`✅ Seeded ${demoRows.length} demo + ${masterclassRows.length} masterclass bookings`);
  console.log(`   Attached to user: ${user.email}`);
}

main()
  .catch((e) => { console.error(e); process.exit(1); })
  .finally(() => prisma.$disconnect());
