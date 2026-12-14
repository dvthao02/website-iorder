import { NextResponse } from "next/server";
import { z } from "zod";

import { revalidatePath } from "@/lib/publish-cache-revalidation";
import { withRequestContext } from "@/lib/request-context";
import { getRequestAdministrator } from "@iorder/shared/server/auth/request-administrator";
import { branchSiteIdSchema } from "@iorder/shared/server/settings/branch-sites.contract";
import { getBranchSiteFrameWithVersion, updateBranchSiteFrame } from "@iorder/shared/server/settings/branch-site-frame.service";
import { logger } from "@iorder/shared/server/shared/logger";
import { findBranchSite } from "@iorder/shared/server/shared/branch-site-paths";
import { ContentVersionConflictError, versionedWriteRequestSchema } from "@iorder/shared/server/shared/content-version";

type FrameRouteProps = { params: Promise<{ id: string }> };

const fail = (code: string, message: string, status: number) => NextResponse.json({ error: { code, message } }, { status });

// Khung của một website nhánh (tên, logo, nút header, liên kết về iOrder, liên hệ): xem = settings.view, lưu = settings.update.
async function handleGET(_: Request, { params }: FrameRouteProps) {
  const user = await getRequestAdministrator();
  if (!user) return fail("UNAUTHORIZED", "Vui lòng đăng nhập lại.", 401);
  const id = branchSiteIdSchema.safeParse((await params).id);
  if (!id.success || !findBranchSite(id.data)) return fail("NOT_FOUND", "Không tìm thấy website nhánh.", 404);
  return NextResponse.json(await getBranchSiteFrameWithVersion(id.data));
}

async function handlePUT(request: Request, { params }: FrameRouteProps) {
  const user = await getRequestAdministrator();
  if (!user) return fail("UNAUTHORIZED", "Vui lòng đăng nhập lại.", 401);
  const id = branchSiteIdSchema.safeParse((await params).id);
  if (!id.success || !findBranchSite(id.data)) return fail("NOT_FOUND", "Không tìm thấy website nhánh.", 404);
  try {
    const { values, expectedVersion } = versionedWriteRequestSchema.parse(await request.json());
    const result = await updateBranchSiteFrame(id.data, values, user.userId, expectedVersion);
    // Khung nhánh đi chung gói nội dung dùng chung của website nên làm mới cả website như chân trang.
    revalidatePath("/", "layout");
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof ContentVersionConflictError) return fail("VERSION_CONFLICT", error.message, 409);
    if (error instanceof z.ZodError || error instanceof SyntaxError) return fail("INVALID_INPUT", "Kiểm tra tên thương hiệu, email và các liên kết trước khi lưu.", 400);
    logger.error("Lưu khung website nhánh thất bại.", { request, site: id.data, error });
    return fail("INTERNAL_ERROR", "Không thể lưu khung website nhánh lúc này.", 500);
  }
}

export const GET = withRequestContext(handleGET);
export const PUT = withRequestContext(handlePUT);
