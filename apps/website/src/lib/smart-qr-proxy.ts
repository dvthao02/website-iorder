import { NextResponse, type NextRequest } from "next/server";

import { logger } from "@iorder/shared/server/shared/logger";
import { smartQrResolutionSchema, type SmartQrResolution } from "@iorder/shared/server/smart-qr/smart-qr.contract";
import { uiMessages } from "@iorder/shared/server/translations/ui-messages";
import { plainPage } from "./landing-proxy";
import { ipadDetectionPage, isPrefetch, smartQrHintOf, smartQrSlugOf } from "./smart-qr-target";

// Quét Smart QR: iorder.vn/qr/<slug> → 302 tới link đúng với thiết bị. Hỏi Backend ở mỗi lượt (không nhớ đệm) nên đổi link ở CMS có hiệu lực ngay.
// Đích luôn lấy từ CMS, không bao giờ từ địa chỉ khách gửi lên, nên không thể lợi dụng để chuyển hướng tới trang lạ.

/** Vì sao mã không mở được, đọc ở app/(web)/qr/[slug]/not-found.tsx. Proxy luôn xóa header cùng tên do khách gửi. */
export const smartQrStateHeader = "x-iorder-qr-state";

const backendUrl = (process.env.BACKEND_URL ?? "http://localhost:3002").replace(/\/$/, "");
const timeoutMs = 5_000;

// no-store + Vary: trình duyệt, Cloudflare và nginx không được giữ câu trả lời của thiết bị này cho thiết bị khác hay giữ link cũ.
function uncached(response: NextResponse) {
  response.headers.set("cache-control", "private, no-store, max-age=0");
  response.headers.set("vary", "User-Agent");
  response.headers.set("x-robots-tag", "noindex, nofollow");
  return response;
}

async function askBackend(request: NextRequest, slug: string): Promise<SmartQrResolution> {
  const response = await fetch(`${backendUrl}/api/v1/public/smart-qr`, {
    method: "POST", cache: "no-store", headers: { "content-type": "application/json" }, signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({ slug, userAgent: (request.headers.get("user-agent") ?? "").slice(0, 1_000), hint: smartQrHintOf(request.nextUrl.searchParams), countScan: request.method === "GET" && !isPrefetch(request.headers) }),
  });
  if (!response.ok) throw new Error(`Backend trả mã ${response.status} khi tra Smart QR.`);
  return smartQrResolutionSchema.parse(await response.json());
}

function notFoundPage(forwarded: Headers, state: "not_found" | "disabled" | "unconfigured") {
  forwarded.set(smartQrStateHeader, state);
  return uncached(NextResponse.next({ request: { headers: forwarded } }));
}

/** Trả lời cho /qr/<slug>; null khi không phải địa chỉ Smart QR. */
export async function smartQrResponse(request: NextRequest, forwarded: Headers, pathname: string): Promise<NextResponse | null> {
  const slug = smartQrSlugOf(pathname);
  if (slug === undefined) return null;
  if (request.method !== "GET" && request.method !== "HEAD") return new NextResponse(null, { status: 405, headers: { allow: "GET, HEAD" } });
  if (slug === null) return notFoundPage(forwarded, "not_found");
  try {
    const resolution = await askBackend(request, slug);
    if (resolution.outcome === "redirect") return uncached(NextResponse.redirect(resolution.location, 302));
    if (resolution.outcome === "detect") return uncached(new NextResponse(ipadDetectionPage(slug), { headers: { "content-type": "text/html; charset=utf-8" } }));
    return notFoundPage(forwarded, resolution.outcome);
  } catch (error) {
    logger.error("Không tra được Smart QR.", { request, error });
    // Backend ngừng thì bản dịch cũng không đọc được: dùng thẳng câu tiếng Việt gốc.
    const response = plainPage(uiMessages["status.error.title"], `${uiMessages["status.error.description"]} <a href="">${uiMessages["status.retry"]}</a>`, 503);
    response.headers.set("retry-after", "30");
    return uncached(response);
  }
}
