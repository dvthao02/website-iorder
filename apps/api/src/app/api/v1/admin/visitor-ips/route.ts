import { NextResponse } from "next/server";

import { getRequestAdministrator } from "@iorder/shared/server/auth/request-administrator";
import { logger } from "@iorder/shared/server/shared/logger";
import { visitLogQuerySchema } from "@iorder/shared/server/visits/visits.contract";
import { visitsToCsv } from "@iorder/shared/server/visits/visits.csv";
import { exportVisitorVisits, searchVisitorVisits } from "@iorder/shared/server/visits/visits.repository";
import { withRequestContext } from "@/lib/request-context";

export const runtime = "nodejs";

// Nhật ký IP khách truy cập (tìm kiếm, lọc, sắp xếp, phân trang ở máy chủ; `format=csv` để xuất): thông tin nhạy cảm nên cần system.view (proxy.ts, cùng quyền với Tình trạng hệ thống và Nhật ký lỗi).
async function handleGET(request: Request) {
  const administrator = await getRequestAdministrator();
  if (!administrator) {
    return NextResponse.json({ error: { code: "UNAUTHORIZED", message: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." } }, { status: 401 });
  }
  const params = new URL(request.url).searchParams;
  const query = visitLogQuerySchema.parse({ page: params.get("page"), pageSize: params.get("pageSize"), search: params.get("q") ?? "", country: params.get("country") || undefined, from: params.get("from") || undefined, to: params.get("to") || undefined, sort: params.get("sort"), dir: params.get("dir") });
  try {
    if (params.get("format") === "csv") {
      const rows = await exportVisitorVisits(query);
      logger.info("Xuất nhật ký IP truy cập.", { userId: administrator.userId, rows: rows.length });
      const day = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" });
      return new NextResponse(visitsToCsv(rows), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="nhat-ky-ip-${day}.csv"`, "cache-control": "no-store" } });
    }
    return NextResponse.json({ log: await searchVisitorVisits(query) });
  } catch (error) {
    logger.error("Không tải được nhật ký IP truy cập.", { request, error });
    return NextResponse.json({ error: { code: "INTERNAL_ERROR", message: "Không thể tải nhật ký IP lúc này. Vui lòng thử lại." } }, { status: 500 });
  }
}

export const GET = withRequestContext(handleGET);
