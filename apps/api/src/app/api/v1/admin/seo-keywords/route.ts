import { NextResponse } from "next/server";
import { z } from "zod";

import { hasCmsPermission } from "@iorder/shared/server/auth/permissions";
import { getRequestAdministrator } from "@iorder/shared/server/auth/request-administrator";
import { applyKeywordSuggestions, applyKeywordsRequestSchema, getKeywordOverview } from "@iorder/shared/server/seo-keywords/seo-keywords.service";
import { targetKeywordGroups } from "@iorder/shared/server/seo-keywords/seo-keywords";
import { logger } from "@iorder/shared/server/shared/logger";
import { withRequestContext } from "@/lib/request-context";

export const runtime = "nodejs";

const fail = (code: string, message: string, status: number) => NextResponse.json({ error: { code, message } }, { status });

// Đề xuất từ khóa chính cho phần mềm, giải pháp, thiết bị chưa có (CMS › Từ khóa SEO). GET chỉ đọc; POST ghi các mục người vận hành đã duyệt.
// Proxy cho qua khi có quyền xem/sửa sản phẩm hoặc thiết bị (sửa thêm trang, bài viết khi gán trang đích cho cụm); ở đây thu hẹp đúng theo loại mục.
async function handleGET(request: Request) {
  const administrator = await getRequestAdministrator();
  if (!administrator) return fail("UNAUTHORIZED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", 401);
  try {
    const { items, coverage, candidates } = await getKeywordOverview({ equipment: hasCmsPermission(administrator, "equipment.view"), offerings: hasCmsPermission(administrator, "offerings.view"), pages: hasCmsPermission(administrator, "pages.view"), posts: hasCmsPermission(administrator, "posts.view") });
    return NextResponse.json({ items, targets: targetKeywordGroups, coverage, candidates });
  } catch (error) {
    logger.error("Không lập được đề xuất từ khóa SEO.", { request, error });
    return fail("INTERNAL_ERROR", "Không lập được đề xuất từ khóa lúc này. Vui lòng thử lại.", 500);
  }
}

async function handlePOST(request: Request) {
  const administrator = await getRequestAdministrator();
  if (!administrator) return fail("UNAUTHORIZED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", 401);
  let body: z.infer<typeof applyKeywordsRequestSchema>;
  try { body = applyKeywordsRequestSchema.parse(await request.json()); }
  catch { return fail("INVALID_INPUT", "Danh sách từ khóa không hợp lệ: mỗi từ khóa 2–80 ký tự, tối đa 200 mục mỗi lần.", 400); }
  const results = await applyKeywordSuggestions(body, administrator.userId,
    (kind) => hasCmsPermission(administrator, kind === "equipment" ? "equipment.update" : kind === "page" ? "pages.update" : kind === "news" || kind === "guide" ? "posts.update" : "offerings.update"),
    (error, id) => logger.error("Không lưu được từ khóa chính đã duyệt.", { request, error, id }));
  return NextResponse.json({ results });
}

export const GET = withRequestContext(handleGET);
export const POST = withRequestContext(handlePOST);
