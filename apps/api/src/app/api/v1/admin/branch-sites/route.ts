import { NextResponse } from "next/server";
import { z } from "zod";

import { revalidatePath } from "@/lib/publish-cache-revalidation";
import { withRequestContext } from "@/lib/request-context";
import { getRequestAdministrator } from "@iorder/shared/server/auth/request-administrator";
import { BranchSitePathError, createBranchSiteFromCms, getBranchSitesOverview } from "@iorder/shared/server/settings/branch-sites.service";
import { ContentVersionConflictError } from "@iorder/shared/server/shared/content-version";
import { logger } from "@iorder/shared/server/shared/logger";

const fail = (code: string, message: string, status: number) => NextResponse.json({ error: { code, message } }, { status });

// Danh sách website nhánh kèm trạng thái và số liệu (CMS › Website nhánh). Quyền: settings.view (ánh xạ ở admin-permission.ts).
async function handleGET(request: Request) {
  const user = await getRequestAdministrator();
  if (!user) return fail("UNAUTHORIZED", "Vui lòng đăng nhập lại.", 401);
  try {
    return NextResponse.json(await getBranchSitesOverview());
  } catch (error) {
    logger.error("Đọc danh sách website nhánh thất bại.", { request, error });
    return fail("INTERNAL_ERROR", "Không thể tải danh sách website nhánh lúc này.", 500);
  }
}

// Tạo website nhánh mới (trống, đang bật): settings.update (admin-permission.ts). Website đọc danh sách nhánh trong gói nội dung dùng chung nên làm mới cả website.
async function handlePOST(request: Request) {
  const user = await getRequestAdministrator();
  if (!user) return fail("UNAUTHORIZED", "Vui lòng đăng nhập lại.", 401);
  try {
    const result = await createBranchSiteFromCms(await request.json(), user.userId);
    revalidatePath("/", "layout");
    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    if (error instanceof ContentVersionConflictError) return fail("VERSION_CONFLICT", error.message, 409);
    if (error instanceof BranchSitePathError) return fail("PATH_TAKEN", error.message, 409);
    if (error instanceof z.ZodError || error instanceof SyntaxError) return fail("INVALID_INPUT", "Kiểm tra lại mã (chữ thường không dấu và số, 2–30 ký tự, bắt đầu bằng chữ) và tên website.", 400);
    logger.error("Tạo website nhánh thất bại.", { request, error });
    return fail("INTERNAL_ERROR", "Không thể tạo website nhánh lúc này.", 500);
  }
}

export const GET = withRequestContext(handleGET);
export const POST = withRequestContext(handlePOST);
