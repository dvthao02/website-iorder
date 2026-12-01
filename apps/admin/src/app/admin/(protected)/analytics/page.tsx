import { requireAdminPermission } from "@/lib/admin-guard";
import { AnalyticsStatus } from "@/components/admin/analytics-status";
import { getAnalyticsDetails, getAnalyticsOverview, getVisitorVisits } from "@/lib/backend";
import { parseDashboardRange } from "@iorder/shared/server/dashboard/dashboard-range";

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ range?: string | string[] }> }) {
  await requireAdminPermission("dashboard.view");
  // Khoảng thời gian (7 / 30 / 90 ngày) nằm trong địa chỉ (?range=), cùng quy ước với Tổng quan; giá trị lạ thì dùng mặc định.
  const { range } = await searchParams;
  const days = parseDashboardRange(Array.isArray(range) ? range[0] : range);
  const overview = await getAnalyticsOverview(days);
  // Chi tiết người truy cập chỉ lấy khi đã kết nối Umami, cùng khoảng ngày với phần tổng quan.
  const details = overview.connection === "connected" ? await getAnalyticsDetails(overview.periodDays) : undefined;
  // Địa chỉ IP cần system.view: không có quyền thì null và phần này không hiện (Backend vẫn là nơi quyết định). IP chỉ giữ 30 ngày nên không theo bộ lọc.
  const visits = await getVisitorVisits();
  return <AnalyticsStatus details={details} overview={overview} visits={visits} />;
}
