import { NextResponse } from "next/server";

import { getAnalyticsSession } from "@iorder/shared/server/analytics/analytics.service";
import { withSessionPageTitles } from "@iorder/shared/server/analytics/page-titles";
import { getRequestAdministrator } from "@iorder/shared/server/auth/request-administrator";
import { hasCmsPermission } from "@iorder/shared/server/auth/permissions";
import { withRequestContext } from "@/lib/request-context";

export const runtime = "nodejs";

// Hành trình một phiên truy cập (các trang đã xem theo thời gian) theo Umami; cần dashboard.view.
async function handleGET(request: Request) {
  const administrator = await getRequestAdministrator();
  if (!administrator) {
    return NextResponse.json({ error: { code: "UNAUTHORIZED", message: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." } }, { status: 401 });
  }
  if (!hasCmsPermission(administrator, "dashboard.view")) return NextResponse.json({ error: { code: "FORBIDDEN", message: "Bạn không có quyền xem số liệu truy cập." } }, { status: 403 });
  const session = await getAnalyticsSession(new URL(request.url).searchParams.get("id") ?? "");
  if (!session) return NextResponse.json({ error: { code: "NOT_FOUND", message: "Không lấy được hành trình của phiên này. Phiên có thể đã hết hạn hoặc công cụ thống kê đang lỗi." } }, { status: 404 });
  return NextResponse.json({ session: await withSessionPageTitles(session) });
}

export const GET = withRequestContext(handleGET);
