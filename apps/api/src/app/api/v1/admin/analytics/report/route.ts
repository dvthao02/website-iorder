import { NextResponse } from "next/server";

import { getAnalyticsReport } from "@iorder/shared/server/analytics/analytics.service";
import { analyticsSections, type AnalyticsSection } from "@iorder/shared/server/analytics/analytics-report";
import { parseAnalyticsQuery } from "@iorder/shared/server/analytics/analytics-query";
import { withReportPageTitles } from "@iorder/shared/server/analytics/page-titles";
import { getRequestAdministrator } from "@iorder/shared/server/auth/request-administrator";
import { hasCmsPermission } from "@iorder/shared/server/auth/permissions";
import { withRequestContext } from "@/lib/request-context";

export const runtime = "nodejs";

const intParam = (value: string | null, fallback: number, min: number, max: number) => {
  const parsed = Number(value);
  return Number.isInteger(parsed) ? Math.min(max, Math.max(min, parsed)) : fallback;
};

// Báo cáo một tab của trang Thống kê truy cập (khoảng tùy chọn, bộ lọc nguồn/thiết bị/quốc gia/đường dẫn); cần dashboard.view như số liệu ở Tổng quan.
async function handleGET(request: Request) {
  const administrator = await getRequestAdministrator();
  if (!administrator) {
    return NextResponse.json({ error: { code: "UNAUTHORIZED", message: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." } }, { status: 401 });
  }
  if (!hasCmsPermission(administrator, "dashboard.view")) return NextResponse.json({ report: { connection: "not_connected" as const } });
  const params = new URL(request.url).searchParams;
  const requested = params.get("section") ?? "overview";
  const section: AnalyticsSection = (analyticsSections as readonly string[]).includes(requested) ? requested as AnalyticsSection : "overview";
  const query = parseAnalyticsQuery(Object.fromEntries(params));
  const sessions = { page: intParam(params.get("page"), 1, 1, 10_000), pageSize: ([25, 50, 100] as number[]).includes(Number(params.get("pageSize"))) ? Number(params.get("pageSize")) : 25, search: params.get("q") ?? "" };
  return NextResponse.json({ report: await withReportPageTitles(await getAnalyticsReport(query, section, sessions)) });
}

export const GET = withRequestContext(handleGET);
