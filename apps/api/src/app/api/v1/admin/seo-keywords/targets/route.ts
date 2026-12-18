import { NextResponse } from "next/server";
import { z } from "zod";

import { getRequestAdministrator } from "@iorder/shared/server/auth/request-administrator";
import { getTargetCoverage } from "@iorder/shared/server/seo-keywords/seo-keywords.service";
import { addTargetKeyword, removeTargetKeyword } from "@iorder/shared/server/seo-keywords/seo-target-keywords";
import { addTargetKeywordRequestSchema, TargetKeywordError } from "@iorder/shared/server/seo-keywords/seo-target-keywords.contract";
import { ContentVersionConflictError } from "@iorder/shared/server/shared/content-version";
import { logger } from "@iorder/shared/server/shared/logger";
import { withRequestContext } from "@/lib/request-context";

export const runtime = "nodejs";

const fail = (code: string, message: string, status: number) => NextResponse.json({ error: { code, message } }, { status });
const statusOf: Record<TargetKeywordError["code"], number> = { DUPLICATE: 409, NOT_FOUND: 404, LIMIT: 400 };

// Thêm/xóa cụm từ khóa mục tiêu (CMS › Từ khóa SEO › Trang đích). Quyền settings.update (ánh xạ ở admin-permission.ts).
// Trả lại danh sách mới kèm độ phủ (trang đang nhắm từng cụm) để CMS vẽ lại bảng mà không tải lại cả màn.
async function respond(result: { groups: Parameters<typeof getTargetCoverage>[0]; version: number }) {
  return NextResponse.json({ targets: result.groups, targetsVersion: result.version, coverage: await getTargetCoverage(result.groups) });
}

function knownFailure(error: unknown) {
  if (error instanceof ContentVersionConflictError) return fail("VERSION_CONFLICT", error.message, 409);
  if (error instanceof TargetKeywordError) return fail(error.code, error.message, statusOf[error.code]);
  if (error instanceof z.ZodError) return fail("INVALID_INPUT", error.issues[0]?.message ?? "Cụm từ khóa không hợp lệ.", 400);
  if (error instanceof SyntaxError) return fail("INVALID_INPUT", "Dữ liệu gửi lên không hợp lệ.", 400);
  return null;
}

async function handlePOST(request: Request) {
  const administrator = await getRequestAdministrator();
  if (!administrator) return fail("UNAUTHORIZED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", 401);
  try {
    return await respond(await addTargetKeyword(addTargetKeywordRequestSchema.parse(await request.json()), administrator.userId));
  } catch (error) {
    const known = knownFailure(error);
    if (known) return known;
    logger.error("Không thêm được cụm từ khóa mục tiêu.", { request, error });
    return fail("INTERNAL_ERROR", "Không thêm được cụm từ khóa lúc này. Vui lòng thử lại.", 500);
  }
}

async function handleDELETE(request: Request) {
  const administrator = await getRequestAdministrator();
  if (!administrator) return fail("UNAUTHORIZED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", 401);
  const url = new URL(request.url);
  const keyword = z.string().trim().min(2).max(80).safeParse(url.searchParams.get("keyword"));
  const version = z.coerce.number().int().nonnegative().safeParse(url.searchParams.get("expectedVersion"));
  if (!keyword.success || !version.success) return fail("INVALID_INPUT", "Thiếu cụm từ khóa cần xóa.", 400);
  try {
    return await respond(await removeTargetKeyword(keyword.data, administrator.userId, version.data));
  } catch (error) {
    const known = knownFailure(error);
    if (known) return known;
    logger.error("Không xóa được cụm từ khóa mục tiêu.", { request, error });
    return fail("INTERNAL_ERROR", "Không xóa được cụm từ khóa lúc này. Vui lòng thử lại.", 500);
  }
}

export const POST = withRequestContext(handlePOST);
export const DELETE = withRequestContext(handleDELETE);
