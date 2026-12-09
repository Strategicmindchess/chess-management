import { requireRole } from "@/lib/dal";
import { Role } from "@/lib/enums";
import {
  listMasterclassBookings,
  updateMasterclassBookingStatus,
} from "@/actions/masterclass-booking-actions";
import { BookingsTable } from "@/components/admin/bookings-table";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Masterclass Bookings | Admin",
};

export default async function AdminMasterclassBookingsPage() {
  await requireRole([Role.ADMIN]);

  const bookings = await listMasterclassBookings();

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
          Masterclass Bookings
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Submissions from students who requested a 55-minute masterclass session.
        </p>
      </div>

      <BookingsTable
        variant="masterclass"
        bookings={bookings.map((b) => ({
          ...b,
          dateOfBirth: b.dateOfBirth as any,
          createdAt: b.createdAt as any,
        })) as any}
        updateStatus={updateMasterclassBookingStatus}
      />
    </div>
  );
}
