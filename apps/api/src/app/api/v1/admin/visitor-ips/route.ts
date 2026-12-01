import { NextResponse } from "next/server";

import { getRequestAdministrator } from "@iorder/shared/server/auth/request-administrator";
import { logger } from "@iorder/shared/server/shared/logger";
import { getVisitorVisitsOverview } from "@iorder/shared/server/visits/visits.repository";
import { withRequestContext } from "@/lib/request-context";

export const runtime = "nodejs";

// Địa chỉ IP khách truy cập: thông tin nhạy cảm nên cần system.view (proxy.ts, cùng quyền với Tình trạng hệ thống và Nhật ký lỗi).
async function handleGET() {
  const administrator = await getRequestAdministrator();
  if (!administrator) {
    return NextResponse.json({ error: { code: "UNAUTHORIZED", message: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." } }, { status: 401 });
  }
  try {
    return NextResponse.json({ overview: await getVisitorVisitsOverview() });
  } catch (error) {
    logger.error("Không tải được danh sách IP truy cập.", { error });
    return NextResponse.json({ error: { code: "INTERNAL_ERROR", message: "Không thể tải danh sách IP lúc này. Vui lòng thử lại." } }, { status: 500 });
  }
}

export const GET = withRequestContext(handleGET);
