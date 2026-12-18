import "dotenv/config";
import { prisma } from "../src/lib/prisma";
import { sessionPay } from "../src/lib/session-rules";

async function seed() {
  const url = new URL(process.env.DATABASE_URL!);
  if (url.hostname !== "localhost" || url.pathname !== "/smc_crm")
    throw new Error("Only the local smc_crm database is supported.");

  const feedback =
    "The student recognised the main tactical ideas and explained how to protect a hanging piece. We practised checking for threats before choosing a move and compared two candidate moves in each position. For the next lesson, I recommend practising simple forks, reviewing the opening principles and solving five short puzzles daily.";
  await prisma.$transaction(async (tx) => {
    const admin = await tx.user.findFirstOrThrow({
      where: { role: "ADMIN", isActive: true },
      select: { id: true },
    });
    const accounts = [];
    for (const [i, name] of ["Aditi", "Aarav", "Diya"].entries()) {
      const email = name.toLowerCase() + "@smc-sample.invalid";
      const role = i === 0 ? "TEACHER" : "STUDENT";
      const user = await tx.user.upsert({
        where: { email },
        update: {},
        create: {
          email,
          role,
          name: name + " (Sample)",
          emailVerified: true,
          ...(i === 0 ? { coachProfile: { create: {} } } : {}),
        },
        select: {
          id: true,
          role: true,
          name: true,
          coachProfile: { select: { id: true } },
        },
      });
      if (user.role !== role || user.name !== name + " (Sample)")
        throw new Error("Sample account conflict");
      accounts.push(user);
    }
    const coachId = accounts[0].coachProfile!.id;
    const topics = [
      "Opening principles",
      "Board vision",
      "Tactical forks",
      "Endgames",
      "First consultation",
    ];
    for (const [i, topic] of topics.entries()) {
      const id = "smc-local-demo-" + i;
      const scheduledAt = new Date("2026-12-19T16:00:00+05:30");
      scheduledAt.setHours(scheduledAt.getHours() + [24, -1, -3, -5, -7][i]);
      const completedAt =
        i > 0 && i < 4 ? new Date(scheduledAt.getTime() + 3300000) : null;
      const conversion = (
        [
          "PENDING_DECISION",
          "PENDING_DECISION",
          "CONVERTED",
          "NOT_CONVERTED",
          "PENDING_DECISION",
        ] as const
      )[i];
      const connection = (
        [
          null,
          "HELD_NOT_CONNECTED",
          "CONNECTED",
          "CONNECTED",
          "DEMO_NOT_HELD",
        ] as const
      )[i];
      await tx.portalSession.upsert({
        where: { id },
        update: {},
        create: {
          id,
          coachId,
          kind: "DEMO",
          title: "[Sample] " + topic,
          scheduledAt,
          duration: 55,
          createdBy: admin.id,
          meetingLink: "https://example.invalid/sample-demo",
          notes: "Local example only. The meeting link is a placeholder.",
          ...(i === 4
            ? {
                lead: "Kabir (Sample)",
                leadContact: "kabir@smc-sample.invalid",
              }
            : {
                participants: {
                  create: { studentId: accounts[1 + (i % 2)].id },
                },
              }),
          completedAt,
          attendance: completedAt ? true : null,
          feedback: completedAt ? feedback : null,
          feedbackSubmittedAt: completedAt,
          conversion,
          connection,
          feedbackLocked: i === 2 || i === 3,
          ...sessionPay({
            kind: "DEMO",
            fee: 100,
            completedAt,
            conversion,
            connection,
          }),
        },
      });
    }
    console.log(
      await tx.portalSession.findMany({
        where: { coachId, id: { startsWith: "smc-local-demo-" } },
        select: { title: true, conversion: true, payoutAmount: true },
        take: 5,
      }),
    );
  });
}

seed().finally(() => prisma.$disconnect());
