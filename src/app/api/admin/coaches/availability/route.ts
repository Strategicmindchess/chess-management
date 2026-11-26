import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/dal";
import { Role } from "@/lib/enums";
import { withLogging } from "@/lib/api-logger";
import { startOfWeek } from "date-fns";

export const dynamic = "force-dynamic";

export const GET = withLogging(async function () {
  await requireRole([Role.ADMIN]);

  try {
    const now = new Date();
    const startOfCurrentWeek = startOfWeek(now, { weekStartsOn: 1 });

    // Automatically purge availability slots from passed weeks
    const purgeResult = await prisma.coachAvailability.deleteMany({
      where: {
        date: {
          lt: startOfCurrentWeek,
        },
      },
    });

    // Fetch all active coaches along with their current/future availability slots and active batches
    const coachesData = await prisma.coachProfile.findMany({
      where: {
        user: {
          isActive: true,
        },
      },
      select: {
        id: true,
        user: {
          select: {
            name: true,
            email: true,
            phone: true,
            profilePictureUrl: true,
          },
        },
        batches: {
          where: {
            isActive: true,
          },
          select: {
            id: true,
            name: true,
            code: true,
          },
          orderBy: {
            name: "asc",
          },
        },
        availabilities: {
          where: {
            date: {
              gte: startOfCurrentWeek,
            },
          },
          select: {
            id: true,
            date: true,
            startTime: true,
            endTime: true,
          },
          orderBy: [
            { date: "asc" },
            { startTime: "asc" },
          ],
        },
      },
      orderBy: {
        user: {
          name: "asc",
        },
      },
    });

    const coaches = coachesData.map((c) => ({
      id: c.id,
      name: c.user.name,
      email: c.user.email,
      phone: c.user.phone,
      profilePictureUrl: c.user.profilePictureUrl,
      batches: c.batches,
      availabilities: c.availabilities.map((a) => ({
        id: a.id,
        date: a.date.toISOString(),
        startTime: a.startTime,
        endTime: a.endTime,
      })),
    }));

    const totalSlots = coaches.reduce((sum, c) => sum + c.availabilities.length, 0);
    const availableCoachesCount = coaches.filter((c) => c.availabilities.length > 0).length;

    return NextResponse.json(
      {
        success: true,
        purgedCount: purgeResult.count,
        currentWeekStart: startOfCurrentWeek.toISOString(),
        totalCoaches: coaches.length,
        availableCoachesCount,
        totalSlots,
        coaches,
      },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  } catch (err: any) {
    console.error("Error fetching coach availability:", err);
    return NextResponse.json(
      { error: err.message || "Failed to fetch coach availability" },
      { status: 500 }
    );
  }
});
