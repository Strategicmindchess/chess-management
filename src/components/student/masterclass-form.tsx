"use client";

import { BookingForm } from "./booking-form";
import { createMasterclassBooking } from "@/actions/masterclass-booking-actions";

export function MasterclassForm({
  defaults,
}: {
  defaults?: { fullName?: string; email?: string; contactNumber?: string };
}) {
  return (
    <BookingForm
      variant="masterclass"
      defaults={defaults}
      onSubmit={async (data) => createMasterclassBooking(data)}
    />
  );
}
