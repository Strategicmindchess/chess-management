import { expect, it, vi } from "vitest";
import { sessionPay, dateRange, words } from "@/lib/session-rules";

it("uses IST month and Monday boundaries", () => {
  const now = new Date("2026-11-30T18:31Z");
  expect(dateRange("month", "", "", now)?.gte.toISOString()).toBe(
    "2026-11-30T18:30:00.000Z",
  );
  expect(dateRange("week", "", "", now)?.gte.toISOString()).toBe(
    "2026-11-29T18:30:00.000Z",
  );
  expect(
    dateRange("custom", "2026-12-01", "2026-12-01")?.lt.toISOString(),
  ).toBe("2026-12-01T18:30:00.000Z");
});

it("counts words without inflating whitespace", () => {
  expect(words("  test\n\t".repeat(49))).toBe(49);
});

it("replaces provisional pay on conversion and excludes unheld demos", () => {
  const demo = {
    kind: "DEMO",
    completedAt: new Date(),
    connection: null,
    conversion: "PENDING_DECISION",
    fee: 125,
  };
  expect(sessionPay({ ...demo, completedAt: null }).payoutAmount).toBe(0);
  expect(sessionPay(demo).payoutAmount).toBe(125);
  expect(
    sessionPay({ ...demo, conversion: "NOT_CONVERTED" }).payoutAmount,
  ).toBe(125);
  expect(sessionPay({ ...demo, conversion: "CONVERTED" }).payoutAmount).toBe(
    Number(process.env.DEMO_CONVERTED_FEE ?? 400),
  );
  expect(
    sessionPay({
      ...demo,
      conversion: "CONVERTED",
      connection: "DEMO_NOT_HELD",
    }).payoutAmount,
  ).toBe(0);
});

const state = vi.hoisted(() => ({ role: "ADMIN", id: "admin" }));
vi.mock("@/lib/dal", () => ({
  requireRole: (roles: string[]) => {
    if (!roles.includes(state.role)) throw new Error("Forbidden");
    return state;
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/workers/queue", () => ({ batchQueue: {} }));
vi.mock("@/lib/api-logger", () => ({ withLogging: (fn: unknown) => fn }));

// Opt in only on a migrated localhost database. All fixtures roll back together.
it.runIf(process.env.SMC_LOCAL_SESSION_TEST === "1")(
  "isolates regular batches and exercises demo and special-session payouts",
  async () => {
    await import("dotenv/config");
    const url = new URL(process.env.DATABASE_URL!);
    expect(["localhost", "127.0.0.1"]).toContain(url.hostname);
    const { prisma: db } = await import("@/lib/prisma");
    const rollback = new Error("rollback fixtures");
    try {
      await db.$transaction(
        async (tx) => {
          vi.doMock("@/lib/prisma", () => ({
            prisma: new Proxy(tx, {
              get(target, prop) {
                return prop === "$transaction"
                  ? (fn: (client: typeof tx) => unknown) => fn(tx)
                  : Reflect.get(target, prop);
              },
            }),
          }));
          const { scheduleSession, updateSession, suggestAccounts } =
            await import("@/actions/portal-sessions");
          const { sessionTotals } = await import("@/services/session-payouts");
          const { createBatch } = await import("@/actions/batch-actions");
          const { GET } = await import("@/app/api/admin/batches/route");
          const { NextRequest } = await import("next/server");
          const key = crypto.randomUUID();
          const coach = await tx.user.create({
            data: {
              name: "Fixture coach",
              role: "TEACHER",
              email: key + "@example.org",
              coachProfile: { create: {} },
            },
            include: { coachProfile: true },
          });
          const students = [1, 2].map((i) => key + i + "@example.org");
          await tx.user.createMany({
            data: students.map((email) => ({
              email,
              name: "Fixture student",
              role: "STUDENT",
            })),
          });
          expect((await suggestAccounts("TEACHER", key)).items).toEqual([
            { name: coach.name, email: coach.email },
          ]);
          expect((await suggestAccounts("STUDENT", key)).items).toHaveLength(2);
          expect((await suggestAccounts("STUDENT", "x")).items).toHaveLength(0);
          state.role = "TEACHER";
          await expect(suggestAccounts("STUDENT", key)).rejects.toThrow(
            "Forbidden",
          );
          state.role = "ADMIN";
          const form = (values: Record<string, string>) => {
            const data = new FormData();
            for (const [k, v] of Object.entries(values)) data.set(k, v);
            return data;
          };
          const details = {
            coach: coach.email,
            students: students[0],
            lead: "",
            contact: "",
            when: "2025-01-10T14:30",
            duration: "55",
            notes: "",
            fee: "100",
            meetingLink: "https://meet.google.com/aaa-bbbb-ccc",
          };
          const batch = await createBatch({
            type: "GROUP_SESSION",
            code: key.toUpperCase(),
            name: key,
            meetLink: details.meetingLink,
            payoutRate: 300,
            instancesCount: 2,
            schedules: [
              { day: "MONDAY", startTime: "12:00", endTime: "13:00" },
            ],
          });
          expect(batch.success).toBe(true);
          for (const [slot, kind] of [
            "DEMO",
            "DEMO",
            "DEMO",
            "DEMO",
            "DEMO",
            "MASTERCLASS",
            "COVER_UP",
          ].entries()) {
            const special = kind !== "DEMO";
            expect(
              await scheduleSession(
                "",
                form({
                  ...details,
                  when: "2025-01-" + (11 + slot) + "T14:30",
                  kind,
                  title: key,
                  students: special ? students.join(",") : students[0],
                  fee: special ? "300" : "100",
                }),
              ),
            ).toBe("Saved");
          }
          const result = await GET(
            new NextRequest("http://localhost/api/admin/batches?query=" + key),
            {},
          );
          expect((await result.json()).batches).toHaveLength(1);
          const sessions = await tx.portalSession.findMany({
            where: { title: key },
            include: { participants: true },
            take: 7,
          });
          expect(sessions).toHaveLength(7);
          const demos = sessions.filter((s) => s.kind === "DEMO");
          const log = {
            action: "attendance",
            attendance: "present",
            feedback: "word ".repeat(50),
            version: "0",
          };
          state.role = "TEACHER";
          expect(
            await updateSession("", form({ ...log, id: demos[0].id })),
          ).toMatch(/unavailable/);
          state.id = coach.id;
          expect(
            await updateSession(
              "",
              form({ ...log, id: demos[0].id, feedback: "word ".repeat(49) }),
            ),
          ).toMatch(/50 words/);
          for (const demo of demos.slice(0, 4))
            expect(await updateSession("", form({ ...log, id: demo.id }))).toBe(
              "Saved",
            );
          for (const special of sessions.filter((s) => s.kind !== "DEMO")) {
            const marks = Object.fromEntries(
              special.participants.map((p) => [
                "mark-" + p.studentId,
                "present",
              ]),
            );
            expect(
              await updateSession(
                "",
                form({ ...log, ...marks, id: special.id }),
              ),
            ).toBe("Saved");
            state.role = "ADMIN";
            expect(
              await updateSession(
                "",
                form({
                  ...log,
                  ...marks,
                  id: special.id,
                  version: "1",
                  ["mark-" + special.participants[0].studentId]: "absent",
                }),
              ),
            ).toBe("Saved");
            state.role = "TEACHER";
          }
          state.role = "COORDINATOR";
          for (const [i, conversion] of [
            "CONVERTED",
            "NOT_CONVERTED",
            "PENDING_DECISION",
          ].entries()) {
            expect(
              await updateSession(
                "",
                form({
                  action: "review",
                  id: demos[i].id,
                  version: "1",
                  conversion,
                  connection: i === 2 ? "DEMO_NOT_HELD" : "CONNECTED",
                  fee: "900",
                }),
              ),
            ).toBe("Saved");
          }
          state.role = "TEACHER";
          expect(
            await updateSession(
              "",
              form({ ...log, id: demos[0].id, version: "2" }),
            ),
          ).toMatch(/locked/);
          const totals = await sessionTotals(
            new Date("2025-01-01"),
            new Date("2025-02-01"),
            coach.coachProfile!.id,
          );
          expect(totals.reduce((sum, item) => sum + item.payoutAmount, 0)).toBe(
            800 + Number(process.env.DEMO_CONVERTED_FEE ?? 400),
          );
          state.role = "ADMIN";
          const { getCoachPayoutSummary } =
            await import("@/actions/payout-actions");
          const summary = (await getCoachPayoutSummary("2025-01")).find(
            (item) => item.coachId === coach.coachProfile!.id,
          );
          expect(summary?.totalSessions).toBe(5);
          expect(summary?.grossPayout).toBe(
            800 + Number(process.env.DEMO_CONVERTED_FEE ?? 400),
          );
          const { demoMetrics } = await import("@/services/demo-metrics");
          const counts = await demoMetrics(undefined, coach.email);
          expect(counts.Scheduled).toBe(BigInt(5));
          expect(counts.Converted).toBe(BigInt(1));
          expect(
            Number(counts.Conducted) + Number(counts["Not conducted"]),
          ).toBe(5);
          const checkDemoPay = async (expected: number) => {
            const admin = (await getCoachPayoutSummary("2025-01")).find(
              (item) => item.coachId === coach.coachProfile!.id,
            );
            const teacher = await sessionTotals(
              new Date("2024-12-31T18:30Z"),
              new Date("2025-01-31T18:29:59.999Z"),
              coach.coachProfile!.id,
            );
            expect(
              teacher.find((t) => t.batch.code === "DEMO")?.payoutAmount,
            ).toBe(expected);
            expect(admin?.grossPayout).toBe(expected + 600);
            expect(admin?.totalSessions).toBe(5);
          };
          const converted = Number(process.env.DEMO_CONVERTED_FEE ?? 400);
          await checkDemoPay(converted + 200);
          const review = {
            action: "review",
            id: demos[3].id,
            version: "1",
            fee: "175",
            connection: "CONNECTED",
            conversion: "PENDING_DECISION",
          };
          expect(await updateSession("", form(review))).toBe("Saved");
          await checkDemoPay(converted + 275);
          expect(await updateSession("", form(review))).toMatch(/changed/);
          await checkDemoPay(converted + 275);
          expect(
            await updateSession(
              "",
              form({
                ...review,
                version: "2",
                conversion: "CONVERTED",
              }),
            ),
          ).toBe("Saved");
          await checkDemoPay(2 * converted + 100);
          expect(
            await updateSession(
              "",
              form({
                ...review,
                version: "3",
                conversion: "NOT_CONVERTED",
              }),
            ),
          ).toBe("Saved");
          await checkDemoPay(converted + 275);
          // A retry must not create another payable session.
          const duplicate = { ...details, title: key + "-retry", kind: "DEMO" };
          expect(await scheduleSession("", form(duplicate))).toBe("Saved");
          expect(await scheduleSession("", form(duplicate))).toMatch(
            /already scheduled/,
          );
          const copies = await tx.portalSession.findMany({
            where: { title: duplicate.title },
            select: { id: true },
            take: 3,
          });
          expect(copies).toHaveLength(1);
          state.role = "TEACHER";
          for (const copy of copies) {
            expect(await updateSession("", form({ ...log, id: copy.id }))).toBe(
              "Saved",
            );
          }
          state.role = "ADMIN";
          const afterRetry = (await getCoachPayoutSummary("2025-01")).find(
            (item) => item.coachId === coach.coachProfile!.id,
          );
          expect(afterRetry?.grossPayout).toBe(converted + 975);
          expect(
            await updateSession(
              "",
              form({
                ...review,
                id: demos[4].id,
                version: "0",
                conversion: "CONVERTED",
              }),
            ),
          ).toMatch(/before finalizing/);
          state.role = "TEACHER";
          expect(
            await updateSession(
              "",
              form({
                ...log,
                id: demos[4].id,
                version: "0",
              }),
            ),
          ).toBe("Saved");
          state.role = "ADMIN";
          const future = {
            ...duplicate,
            title: key + "-future",
            when: "2099-03-01T00:00",
          };
          expect(await scheduleSession("", form(future))).toBe("Saved");
          const upcoming = await tx.portalSession.findFirstOrThrow({
            where: { title: future.title },
            select: { id: true },
          });
          state.role = "TEACHER";
          expect(
            await updateSession("", form({ ...log, id: upcoming.id })),
          ).toMatch(/scheduled time/);
          state.role = "ADMIN";
          expect(
            await updateSession("", form({ ...log, id: upcoming.id })),
          ).toMatch(/scheduled time/);
          const march = (await getCoachPayoutSummary("2099-03")).find(
            (item) => item.coachId === coach.coachProfile!.id,
          );
          expect(march).toBeUndefined();
          expect(
            await scheduleSession(
              "",
              form({
                ...future,
                meetingLink: "https://teams.microsoft.com/l/meetup-join/test",
              }),
            ),
          ).toMatch(/Teams is disabled/);
          throw rollback;
        },
        { timeout: 30000 },
      );
    } catch (error) {
      if (error !== rollback) throw error;
    } finally {
      await db.$disconnect();
    }
  },
  40000,
);
