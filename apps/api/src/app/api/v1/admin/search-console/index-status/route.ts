import { NextResponse } from "next/server";

import { getRequestAdministrator } from "@iorder/shared/server/auth/request-administrator";
import { checkSearchConsoleIndex, getSearchConsoleIndexReport, SearchConsoleCheckError } from "@iorder/shared/server/search-console/search-console";
import { logger } from "@iorder/shared/server/shared/logger";
import { denyUnless } from "@/lib/admin-access";
import { withRequestContext } from "@/lib/request-context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Hỏi Google từng trang (tối đa 200, 6 yêu cầu cùng lúc) mất khoảng 10–40 giây.
export const maxDuration = 90;

// Tình trạng từng trang trên Google (URL Inspection API). GET: lần hỏi gần nhất (settings.view). POST: hỏi lại ngay (settings.update;
// bấm lại trong 30 phút thì trả kết quả đã lưu). Chỉ đọc trên Google, không gửi yêu cầu lập chỉ mục.
const noStore = { "cache-control": "no-store" };

async function handleGET() {
  const user = await getRequestAdministrator();
  if (!user) return NextResponse.json({ error: { code: "UNAUTHORIZED", message: "Vui lòng đăng nhập lại." } }, { status: 401 });
  const denied = denyUnless(user, "settings.view");
  if (denied) return denied;
  return NextResponse.json({ index: await getSearchConsoleIndexReport() }, { headers: noStore });
}

async function handlePOST(request: Request) {
  const user = await getRequestAdministrator();
  if (!user) return NextResponse.json({ error: { code: "UNAUTHORIZED", message: "Vui lòng đăng nhập lại." } }, { status: 401 });
  const denied = denyUnless(user, "settings.update");
  if (denied) return denied;
  try {
    return NextResponse.json({ index: await checkSearchConsoleIndex() }, { headers: noStore });
  } catch (error) {
    // Lỗi phía Google/cấu hình: 422 (không 502, Cloudflare sẽ thay trang lỗi) để người vận hành đọc được lời nhắc.
    if (error instanceof SearchConsoleCheckError) return NextResponse.json({ error: { code: "SEARCH_CONSOLE_CHECK_FAILED", message: error.message } }, { status: 422, headers: noStore });
    logger.error("Search Console: lỗi không xác định khi hỏi tình trạng trang.", { request, error });
    return NextResponse.json({ error: { code: "INTERNAL_ERROR", message: "Không hỏi được Google lúc này. Thử lại sau." } }, { status: 500, headers: noStore });
  }
}

export const GET = withRequestContext(handleGET);
export const POST = withRequestContext(handlePOST);
