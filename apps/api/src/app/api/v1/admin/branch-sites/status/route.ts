import { NextResponse } from "next/server";

import { withRequestContext } from "@/lib/request-context";
import { getRequestAdministrator } from "@iorder/shared/server/auth/request-administrator";
import { getBranchSiteRegistry } from "@iorder/shared/server/settings/branch-sites.service";
import { logger } from "@iorder/shared/server/shared/logger";

const fail = (code: string, message: string, status: number) => NextResponse.json({ error: { code, message } }, { status });

// Danh sách nhánh tạo ở CMS và trạng thái từng nhánh (bật/tắt/đã xóa) cho khung CMS (thanh bên, khuôn nhánh): ai đăng nhập CMS cũng đọc được
// (admin-permission.ts).
async function handleGET(request: Request) {
  const user = await getRequestAdministrator();
  if (!user) return fail("UNAUTHORIZED", "Vui lòng đăng nhập lại.", 401);
  try {
    return NextResponse.json(await getBranchSiteRegistry());
  } catch (error) {
    logger.error("Đọc trạng thái website nhánh thất bại.", { request, error });
    return fail("INTERNAL_ERROR", "Không thể tải trạng thái website nhánh lúc này.", 500);
  }
}

export const GET = withRequestContext(handleGET);
