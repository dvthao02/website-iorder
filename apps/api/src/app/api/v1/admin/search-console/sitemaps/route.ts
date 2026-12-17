import { NextResponse } from "next/server";
import { z } from "zod";

import { getRequestAdministrator } from "@iorder/shared/server/auth/request-administrator";
import { removeSearchConsoleSitemap, SearchConsoleCheckError } from "@iorder/shared/server/search-console/search-console";
import { logger } from "@iorder/shared/server/shared/logger";
import { denyUnless } from "@/lib/admin-access";
import { withRequestContext } from "@/lib/request-context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// DELETE ?path=<địa chỉ sơ đồ trang>: gỡ sơ đồ trang cũ khỏi Search Console (không gỡ được sitemap.xml hiện tại). Quyền sửa cài đặt.
const pathSchema = z.string().url().max(500);

async function handleDELETE(request: Request) {
  const user = await getRequestAdministrator();
  if (!user) return NextResponse.json({ error: { code: "UNAUTHORIZED", message: "Vui lòng đăng nhập lại." } }, { status: 401 });
  const denied = denyUnless(user, "settings.update");
  if (denied) return denied;
  const parsed = pathSchema.safeParse(new URL(request.url).searchParams.get("path"));
  if (!parsed.success) return NextResponse.json({ error: { code: "INVALID_INPUT", message: "Địa chỉ sơ đồ trang không hợp lệ." } }, { status: 400 });
  try {
    await removeSearchConsoleSitemap(parsed.data, user.userId);
    return NextResponse.json({ removed: parsed.data });
  } catch (error) {
    if (error instanceof SearchConsoleCheckError) return NextResponse.json({ error: { code: "SEARCH_CONSOLE_SITEMAP_FAILED", message: error.message } }, { status: 422 });
    logger.error("Search Console: lỗi không xác định khi gỡ sơ đồ trang.", { request, error });
    return NextResponse.json({ error: { code: "INTERNAL_ERROR", message: "Không gỡ được sơ đồ trang lúc này. Thử lại sau." } }, { status: 500 });
  }
}

export const DELETE = withRequestContext(handleDELETE);
