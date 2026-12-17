import { NextResponse } from "next/server";
import { z } from "zod";

import { revalidatePath } from "@/lib/publish-cache-revalidation";
import { withRequestContext } from "@/lib/request-context";
import { getRequestAdministrator } from "@iorder/shared/server/auth/request-administrator";
import { branchSiteIdSchema } from "@iorder/shared/server/settings/branch-sites.contract";
import { BranchSiteStateError, deleteBranchSiteContent, updateBranchSiteStatus } from "@iorder/shared/server/settings/branch-sites.service";
import { ContentVersionConflictError } from "@iorder/shared/server/shared/content-version";
import { findBranchSite } from "@iorder/shared/server/shared/branch-site-paths";
import { logger } from "@iorder/shared/server/shared/logger";

type BranchSiteRouteProps = { params: Promise<{ id: string }> };

const fail = (code: string, message: string, status: number) => NextResponse.json({ error: { code, message } }, { status });

function knownError(error: unknown) {
  if (error instanceof ContentVersionConflictError) return fail("VERSION_CONFLICT", error.message, 409);
  if (error instanceof BranchSiteStateError) return fail("INVALID_STATE", error.message, 409);
  if (error instanceof z.ZodError || error instanceof SyntaxError) return fail("INVALID_INPUT", "Yêu cầu không hợp lệ. Vui lòng tải lại trang.", 400);
  return null;
}

// Bật / tắt (hoặc tạo lại nhánh đã xóa): settings.update. Website đọc trạng thái trong gói nội dung dùng chung nên làm mới cả website.
async function handlePUT(request: Request, { params }: BranchSiteRouteProps) {
  const user = await getRequestAdministrator();
  if (!user) return fail("UNAUTHORIZED", "Vui lòng đăng nhập lại.", 401);
  const id = branchSiteIdSchema.safeParse((await params).id);
  if (!id.success || !findBranchSite(id.data)) return fail("NOT_FOUND", "Không tìm thấy website nhánh.", 404);
  try {
    const result = await updateBranchSiteStatus(id.data, await request.json(), user.userId);
    revalidatePath("/", "layout");
    return NextResponse.json(result);
  } catch (error) {
    const response = knownError(error);
    if (response) return response;
    logger.error("Đổi trạng thái website nhánh thất bại.", { request, site: id.data, error });
    return fail("INTERNAL_ERROR", "Không thể đổi trạng thái website nhánh lúc này.", 500);
  }
}

// Xóa hẳn nội dung của nhánh, hoặc gỡ nhánh đã xóa khỏi danh sách (mode "list"): module settings không có quyền xóa nên chỉ Super Admin (admin-permission.ts).
async function handleDELETE(request: Request, { params }: BranchSiteRouteProps) {
  const user = await getRequestAdministrator();
  if (!user) return fail("UNAUTHORIZED", "Vui lòng đăng nhập lại.", 401);
  const id = branchSiteIdSchema.safeParse((await params).id);
  if (!id.success || !findBranchSite(id.data)) return fail("NOT_FOUND", "Không tìm thấy website nhánh.", 404);
  try {
    const outcome = await deleteBranchSiteContent(id.data, await request.json(), user.userId);
    if (outcome.removed) return NextResponse.json({ version: outcome.version });
    revalidatePath("/", "layout");
    return NextResponse.json({ result: outcome.result });
  } catch (error) {
    const response = knownError(error);
    if (response) return response;
    logger.error("Xóa website nhánh thất bại.", { request, site: id.data, error });
    return fail("INTERNAL_ERROR", "Không thể xóa website nhánh lúc này. Chưa có gì bị xóa.", 500);
  }
}

export const PUT = withRequestContext(handlePUT);
export const DELETE = withRequestContext(handleDELETE);
