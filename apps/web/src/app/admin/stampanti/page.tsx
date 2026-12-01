import type { Metadata } from "next";
import { Suspense } from "react";
import { PrintingManager } from "@/components/admin/printing/printing-manager";
import { Skeleton } from "@/components/ui/feedback";
import { requireStaffPage } from "@/server/auth/session";
import { getPrintingOverview } from "@/server/services/printing/admin";
import { getRestaurantConfig } from "@/server/services/restaurant";

export const metadata: Metadata = { title: "Stampanti" };

async function Manager() {
  await requireStaffPage("/admin/stampanti", "printing:manage");
  const [overview, config] = await Promise.all([getPrintingOverview(), getRestaurantConfig()]);
  return <PrintingManager initial={overview} timeZone={config.timezone} />;
}

export default function PrintersPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4 p-8">
          <Skeleton className="h-10 w-48" />
          <Skeleton className="h-40 rounded-2xl" />
          <Skeleton className="h-[420px] rounded-2xl" />
        </div>
      }
    >
      <Manager />
    </Suspense>
  );
}
