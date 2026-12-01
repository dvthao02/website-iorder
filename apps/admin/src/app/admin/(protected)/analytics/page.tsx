import { requireAdminPermission } from "@/lib/admin-guard";
import { AnalyticsStatus } from "@/components/admin/analytics-status";
import { getAnalyticsDetails, getAnalyticsOverview, getVisitorVisits } from "@/lib/backend";

export default async function AnalyticsPage() {
  await requireAdminPermission("dashboard.view");
  const overview = await getAnalyticsOverview();
  // Chi tiết người truy cập chỉ lấy khi đã kết nối Umami, cùng khoảng ngày với phần tổng quan.
  const details = overview.connection === "connected" ? await getAnalyticsDetails(overview.periodDays) : undefined;
  // Địa chỉ IP cần system.view: không có quyền thì null và phần này không hiện (Backend vẫn là nơi quyết định).
  const visits = await getVisitorVisits();
  return <AnalyticsStatus details={details} overview={overview} visits={visits} />;
}
