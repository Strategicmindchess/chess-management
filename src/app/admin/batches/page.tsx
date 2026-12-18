import Link from "next/link";
import type { Metadata } from "next";
import { AdminBatchesClient } from "./admin-batches-client";
import { Suspense } from "react";
import { Loader2 } from "lucide-react";

export const metadata: Metadata = { title: "Batches · SMC CRM" };

export default function AdminBatchesPage() {
  return (
    <Suspense fallback={
      <div className="flex h-[60vh] items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-brand-500" />
      </div>
    }>
      <AdminBatchesClient />
      <Link className="mt-6 inline-flex rounded-lg bg-brand-600 px-4 py-3 text-sm font-semibold text-white" href="/admin/special-sessions">Cover-up &amp; Masterclass Management</Link>
    </Suspense>
  );
}

