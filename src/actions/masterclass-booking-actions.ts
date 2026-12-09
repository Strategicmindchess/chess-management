"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getCurrentUser, requireRole } from "@/lib/dal";
import { notifyAllAdmins } from "@/lib/notifications";
import {
  masterclassBookingSchema,
  updateMasterclassBookingStatusSchema,
  type MasterclassBookingInput,
} from "@/lib/validation/booking";
import type { ActionResult } from "@/lib/types";

export async function createMasterclassBooking(
  input: MasterclassBookingInput
): Promise<ActionResult> {
  const user = await getCurrentUser();

  const parsed = masterclassBookingSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  const d = parsed.data;

  const dob = new Date(d.dateOfBirth);
  if (isNaN(dob.getTime())) {
    return { success: false, error: "Invalid date of birth." };
  }

  try {
    const booking = await prisma.masterclassBooking.create({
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
        preferredTopic: d.preferredTopic ?? null,
      },
    });

    try {
      const topic = d.preferredTopic ? ` — Topic: "${d.preferredTopic}"` : "";
      await notifyAllAdmins({
        type: "TICKET_RAISED",
        title: "New Masterclass Booking",
        message: `${d.fullName} (${d.chessLevel}) from ${d.city} requested a 55-minute masterclass${topic}.`,
        href: "/admin/tickets/masterclass-bookings",
        baseEventKey: `MASTERCLASS_BOOKING:${booking.id}`,
        priority: "NORMAL",
      });
    } catch (e) {
      console.warn("Failed to send masterclass booking notification:", e);
    }

    revalidatePath("/student/masterclass");
    revalidatePath("/admin/tickets/masterclass-bookings");
    return { success: true };
  } catch (err: any) {
    console.error("createMasterclassBooking error:", err);
    return { success: false, error: "Failed to submit booking. Please try again." };
  }
}

export async function listMasterclassBookings() {
  await requireRole(["ADMIN"]);

  return prisma.masterclassBooking.findMany({
    orderBy: { createdAt: "desc" },
    include: {
      user: { select: { name: true, email: true } },
    },
  });
}

export async function updateMasterclassBookingStatus(input: {
  bookingId: string;
  status: string;
  adminNote?: string | null;
}): Promise<ActionResult> {
  await requireRole(["ADMIN"]);

  const parsed = updateMasterclassBookingStatusSchema.safeParse(input);
  if (!parsed.success) {
    return { success: false, error: parsed.error.issues[0]?.message ?? "Invalid input." };
  }

  try {
    await prisma.masterclassBooking.update({
      where: { id: parsed.data.bookingId },
      data: {
        status: parsed.data.status as any,
        adminNote: parsed.data.adminNote ?? undefined,
      },
    });

    revalidatePath("/admin/tickets/masterclass-bookings");
    return { success: true };
  } catch (err: any) {
    console.error("updateMasterclassBookingStatus error:", err);
    return { success: false, error: "Failed to update booking status." };
  }
}
