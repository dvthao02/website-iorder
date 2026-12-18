import { NextResponse } from "next/server";

import { getRequestAdministrator } from "@iorder/shared/server/auth/request-administrator";
import { getSearchConsoleIndexCheckState, getSearchConsoleIndexReport, inspectSearchConsolePages, SearchConsoleCheckError, startSearchConsoleIndexCheck } from "@iorder/shared/server/search-console/search-console";
import { searchConsoleInspectRequestSchema } from "@iorder/shared/server/search-console/search-console.contract";
import { logger } from "@iorder/shared/server/shared/logger";
import { denyUnless } from "@/lib/admin-access";
import { withRequestContext } from "@/lib/request-context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Hỏi Google từng trang (tối đa 200, 6 yêu cầu cùng lúc) mất khoảng 10–90 giây.
export const maxDuration = 90;
// Lớp chuyển tiếp của CMS cắt yêu cầu sau 30 giây (Cloudflare sau 100 giây): hỏi cả sơ đồ trang quá mốc này thì trả 202, việc hỏi
// chạy tiếp trong tiến trình Backend và CMS hỏi lại GET (checking) tới khi xong.
const waitForCheckMilliseconds = 20_000;

// Tình trạng từng trang trên Google (URL Inspection API). GET: lần hỏi gần nhất, kèm đang hỏi hay không và lỗi của lần hỏi trước
// (settings.view). POST: hỏi lại ngay (settings.update; bấm lại trong 30 phút thì trả kết quả đã lưu; lâu quá thì 202 { running: true });
// thân { urls: [...] } thì chỉ hỏi những trang đó (tối đa 20, chọn ở bảng URL).
// Chỉ đọc trên Google, không gửi yêu cầu lập chỉ mục.
const noStore = { "cache-control": "no-store" };

async function handleGET() {
  const user = await getRequestAdministrator();
  if (!user) return NextResponse.json({ error: { code: "UNAUTHORIZED", message: "Vui lòng đăng nhập lại." } }, { status: 401 });
  const denied = denyUnless(user, "settings.view");
  if (denied) return denied;
  const { checking, failure } = getSearchConsoleIndexCheckState();
  return NextResponse.json({ index: await getSearchConsoleIndexReport(), checking, failure }, { headers: noStore });
}

async function handlePOST(request: Request) {
  const user = await getRequestAdministrator();
  if (!user) return NextResponse.json({ error: { code: "UNAUTHORIZED", message: "Vui lòng đăng nhập lại." } }, { status: 401 });
  const denied = denyUnless(user, "settings.update");
  if (denied) return denied;
  const body = await request.json().catch(() => null) as { urls?: unknown } | null;
  let urls: string[] | null = null;
  if (body && typeof body === "object" && "urls" in body) {
    const parsed = searchConsoleInspectRequestSchema.safeParse(body);
    if (!parsed.success) return NextResponse.json({ error: { code: "INVALID_INPUT", message: parsed.error.issues[0]?.message ?? "Danh sách trang không hợp lệ." } }, { status: 400, headers: noStore });
    urls = parsed.data.urls;
  }
  try {
    if (urls) return NextResponse.json({ index: await inspectSearchConsolePages(urls) }, { headers: noStore });
    const running = startSearchConsoleIndexCheck();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const outcome = await Promise.race([
      running.then((index) => ({ index }), (error: unknown) => ({ error })),
      new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), waitForCheckMilliseconds); }),
    ]).finally(() => clearTimeout(timer));
    if (!outcome) {
      // Chạy tiếp sau khi đã trả lời: lỗi phía Google đã ghi vào trạng thái cho CMS đọc; lỗi lạ thì ghi Nhật ký lỗi.
      running.catch((error: unknown) => {
        if (!(error instanceof SearchConsoleCheckError)) logger.error("Search Console: lỗi không xác định khi hỏi tình trạng trang.", { error });
      });
      return NextResponse.json({ running: true }, { status: 202, headers: noStore });
    }
    if ("error" in outcome) throw outcome.error;
    return NextResponse.json({ index: outcome.index }, { headers: noStore });
  } catch (error) {
    // Lỗi phía Google/cấu hình: 422 (không 502, Cloudflare sẽ thay trang lỗi) để người vận hành đọc được lời nhắc.
    if (error instanceof SearchConsoleCheckError) return NextResponse.json({ error: { code: "SEARCH_CONSOLE_CHECK_FAILED", message: error.message } }, { status: 422, headers: noStore });
    logger.error("Search Console: lỗi không xác định khi hỏi tình trạng trang.", { request, error });
    return NextResponse.json({ error: { code: "INTERNAL_ERROR", message: "Không hỏi được Google lúc này. Thử lại sau." } }, { status: 500, headers: noStore });
  }
}

export const GET = withRequestContext(handleGET);
export const POST = withRequestContext(handlePOST);
