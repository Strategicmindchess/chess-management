"use client";

import { BookingForm } from "./booking-form";
import { createDemoBooking } from "@/actions/demo-booking-actions";

export function DemoClassForm({
  defaults,
}: {
  defaults?: { fullName?: string; email?: string; contactNumber?: string };
}) {
  return (
    <BookingForm
      variant="demo"
      defaults={defaults}
      onSubmit={async (data) => createDemoBooking(data)}
    />
  );
}
