import { notFound } from "next/navigation";

import { SmartQrStatsView } from "@/components/admin/smart-qr-stats";
import { requireAdminPermission } from "@/lib/admin-guard";
import { getSmartQr, getSmartQrStats } from "@/lib/backend";
import { parseDashboardRange } from "@iorder/shared/server/dashboard/dashboard-range";

export const dynamic = "force-dynamic";

export default async function SmartQrStatsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ range?: string }> }) {
  await requireAdminPermission("smart_qr.view");
  const [{ id }, { range }] = await Promise.all([params, searchParams]);
  const [code, stats] = await Promise.all([getSmartQr(id), getSmartQrStats(id, parseDashboardRange(range))]);
  if (!code || !stats) notFound();
  return <main className="admin-editor-detail-page"><SmartQrStatsView code={code} stats={stats} /></main>;
}
