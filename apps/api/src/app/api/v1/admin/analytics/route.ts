import { NextResponse } from "next/server";

import { getAnalyticsDetails } from "@iorder/shared/server/analytics/analytics.service";
import { getRequestAdministrator } from "@iorder/shared/server/auth/request-administrator";
import { hasCmsPermission } from "@iorder/shared/server/auth/permissions";
import { parseDashboardRange } from "@iorder/shared/server/dashboard/dashboard-range";
import { withRequestContext } from "@/lib/request-context";

export const runtime = "nodejs";

// Chi tiết người truy cập (nguồn, vị trí, thiết bị, người truy cập gần đây) cho trang Thống kê truy cập; cần dashboard.view như số liệu ở Tổng quan.
async function handleGET(request: Request) {
  const administrator = await getRequestAdministrator();
  if (!administrator) {
    return NextResponse.json({ error: { code: "UNAUTHORIZED", message: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." } }, { status: 401 });
  }
  const days = parseDashboardRange(new URL(request.url).searchParams.get("days"));
  if (!hasCmsPermission(administrator, "dashboard.view")) return NextResponse.json({ details: { connection: "not_connected" as const, periodDays: days } });
  return NextResponse.json({ details: await getAnalyticsDetails(days) });
}

export const GET = withRequestContext(handleGET);
