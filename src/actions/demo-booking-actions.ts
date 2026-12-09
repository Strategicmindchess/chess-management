"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, requireRole } from "@/lib/dal";
import { notifyAllAdmins } from "@/lib/notifications";
import {
  demoBookingSchema,
  updateDemoBookingStatusSchema,
  type DemoBookingInput,
} from "@/lib/validation/booking";
import type { ActionResult } from "@/lib/types";

/**
 * Create a demo class booking. Available to any signed-in user (member or student).
 */
export async function createDemoBooking(input: DemoBookingInput): Promise<ActionResult> {
  const user = await getCurrentUser();

  const parsed = demoBookingSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const d = parsed.data;

  const dob = new Date(d.dateOfBirth);
  if (isNaN(dob.getTime())) {
    return { success: false, error: "Invalid date of birth." };
  }

  try {
    const booking = await prisma.demoBooking.create({
      data: {
        userId: user.id,
        fullName: d.fullName,
        chessLevel: d.chessLevel,
        chessComRating: d.chessComRating ?? null,
        fideRating: d.fideRating ?? null,
        dateOfBirth: dob,
        city: d.city,
        contactNumber: d.contactNumber,
        whatsappNumber: d.whatsappNumber,
        email: d.email,
      },
    });

    // Notify every admin that a fresh demo booking just came in.
    try {
      await notifyAllAdmins({
        type: "TICKET_RAISED",
        title: "New Demo Class Booking",
        message: `${d.fullName} (${d.chessLevel}) from ${d.city} requested a demo class.`,
        href: "/admin/tickets/demo-bookings",
        baseEventKey: `DEMO_BOOKING:${booking.id}`,
        priority: "NORMAL",
      });
    } catch (e) {
      console.warn("Failed to send demo booking notification:", e);
    }

    revalidatePath("/student/demo-class");
    revalidatePath("/admin/tickets/demo-bookings");
    return { success: true };
  } catch (err: any) {
    console.error("createDemoBooking error:", err);
    return { success: false, error: "Failed to submit booking. Please try again." };
  }
}

/**
 * Admin-only: list all demo bookings with the requesting user's name.
 */
export async function listDemoBookings() {
  await requireRole(["ADMIN"]);

  const bookings = await prisma.demoBooking.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      user: { select: { name: true, email: true } },
    },
  });

  return bookings;
}

/**
 * Admin-only: update a booking's status and optional note.
 */
export async function updateDemoBookingStatus(input: {
  bookingId: string;
  status: string;
  adminNote?: string | null;
}): Promise<ActionResult> {
  await requireRole(["ADMIN"]);

  const parsed = updateDemoBookingStatusSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  try {
    await prisma.demoBooking.update({
      where: { id: parsed.data.bookingId },
      data: {
        status: parsed.data.status as any,
        adminNote: parsed.data.adminNote ?? undefined,
      },
    });

    revalidatePath("/admin/tickets/demo-bookings");
    return { success: true };
  } catch (err: any) {
    console.error("updateDemoBookingStatus error:", err);
    return { success: false, error: "Failed to update booking status." };
  }
}
