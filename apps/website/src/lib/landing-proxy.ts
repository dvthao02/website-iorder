import { NextResponse, type NextRequest } from "next/server";

import { answerLandingRequest, findLandingByHost, landingEntryRedirect, type LandingAnswer } from "@iorder/shared/server/landing-sites/landing-request";
import { landingMarker, type LandingRuntime } from "@iorder/shared/server/landing-sites/landing-sites.contract";
import { logger } from "@iorder/shared/server/shared/logger";
import { getLandingPreview, getLandingRegistry } from "./landing-registry";
import { landingHostRoute, landingPreviewPrefix, landingTargetHeader, writeLandingTarget } from "./landing-target";

// Phần của proxy.ts dành cho landing page chạy tên miền riêng: nhận yêu cầu theo tên miền, xem trước bản nháp, và chuyển iorder.vn/<đường dẫn vào> sang landing.

const bareHost = (host: string) => host.split(",")[0].trim().toLowerCase().replace(/:\d+$/, "").replace(/^www\./, "");
/** Tên miền thật mới có thể là landing; localhost, địa chỉ IP và tên container thì khỏi hỏi. */
const mayBeLandingHost = (host: string) => /\.[a-z][a-z0-9-]*$/.test(host);

/** Trang thông báo tối giản trả thẳng từ proxy, không cần Backend. */
export function plainPage(title: string, message: string, status: number) {
  return new NextResponse(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.6 system-ui,sans-serif;color:#1f2937;background:#fff}main{padding:24px;text-align:center;max-width:32rem}h1{font-size:1.5rem;margin:0 0 .5rem}p{margin:0;color:#4b5563}a{color:inherit}</style></head><body><main><h1>${title}</h1><p>${message}</p></main></body></html>`, { status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
}

function fileResponse(request: NextRequest, forwarded: Headers, site: LandingRuntime, answer: Extract<LandingAnswer, { type: "file" }>, previewPrefix?: string) {
  forwarded.set(landingTargetHeader, writeLandingTarget({ siteId: site.id, path: answer.file.path, sha256: answer.file.sha256, size: answer.file.size, status: answer.status, previewPrefix }));
  return NextResponse.rewrite(new URL(landingHostRoute, request.url), { request: { headers: forwarded } });
}

/** Trả lời cho tên miền của landing; null khi tên miền này không phải của landing nào. */
export async function landingHostResponse(request: NextRequest, forwarded: Headers, pathname: string, aliasHosts: readonly string[]): Promise<NextResponse | null> {
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? "";
  const bare = bareHost(host);
  if (!mayBeLandingHost(bare)) return null;
  const registry = await getLandingRegistry();
  const found = findLandingByHost(registry.sites, host);
  // Cấu hình nhầm tên miền chính (hoặc tên miền phụ) của website vào một landing không được làm mất website iOrder.
  if (!found || aliasHosts.some((alias) => bareHost(alias) === bare) || (registry.websiteOrigin && bareHost(new URL(registry.websiteOrigin).host) === bare)) return null;
  const { site, www } = found;
  const answer = answerLandingRequest({ site, www, pathname, search: request.nextUrl.search, websiteOrigin: registry.websiteOrigin });
  if (answer.type === "passthrough") return NextResponse.next({ request: { headers: forwarded } });
  if (request.method !== "GET" && request.method !== "HEAD") return new NextResponse(null, { status: 405, headers: { allow: "GET, HEAD" } });
  if (answer.type === "marker") return new NextResponse(landingMarker(site.id), { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  if (answer.type === "redirect") return NextResponse.redirect(answer.location, answer.status);
  if (answer.type === "text") return new NextResponse(answer.body, { headers: { "content-type": answer.contentType, "cache-control": "public, max-age=300" } });
  if (answer.type === "file") return fileResponse(request, forwarded, site, answer);
  return site.files ? plainPage("Không tìm thấy trang", "Địa chỉ này không có hoặc đã đổi. <a href=\"/\">Về trang chủ</a>", 404) : plainPage("Trang đang được chuẩn bị", "Vui lòng quay lại sau.", 503);
}

/** iorder.vn/proevc → https://proevc.vn. Dùng 302 để tắt hoặc đổi landing có hiệu lực ngay, trình duyệt của khách không nhớ mãi. */
export async function landingEntryResponse(request: NextRequest, pathname: string): Promise<NextResponse | null> {
  const target = landingEntryRedirect((await getLandingRegistry()).sites, pathname, request.nextUrl.search);
  if (!target) return null;
  const response = NextResponse.redirect(target, 302);
  response.headers.set("cache-control", "no-store");
  return response;
}

// Bản xem trước chạy trên tên miền iOrder nên bị nhốt trong sandbox (không có allow-same-origin): mã của landing không đọc được cookie hay dữ liệu của website.
const previewHeaders = { "content-security-policy": "sandbox allow-scripts allow-forms allow-popups allow-modals", "access-control-allow-origin": "*", "cache-control": "private, no-store", "referrer-policy": "no-referrer", "x-robots-tag": "noindex, nofollow" };
const previewOrigin = "https://preview.invalid";

export async function landingPreviewResponse(request: NextRequest, forwarded: Headers, pathname: string): Promise<NextResponse> {
  const withPreviewHeaders = (response: NextResponse) => { for (const [key, value] of Object.entries(previewHeaders)) response.headers.set(key, value); return response; };
  const [, , token = "", ...rest] = pathname.split("/");
  const prefix = `${landingPreviewPrefix}/${token}`;
  if (pathname === prefix) return withPreviewHeaders(NextResponse.redirect(new URL(`${prefix}/`, request.url), 307));
  try {
    const path = `/${rest.join("/")}`;
    const registry = await getLandingPreview(token, !/\.[a-z0-9]+$/i.test(path) || /\.html?$/i.test(path));
    const site = registry?.sites[0];
    if (!registry || !site) return withPreviewHeaders(plainPage("Bản xem trước đã hết hạn", "Hãy mở lại từ CMS.", 404));
    const answer = answerLandingRequest({ site: { ...site, domain: new URL(previewOrigin).host }, www: false, pathname: path, search: request.nextUrl.search, websiteOrigin: registry.websiteOrigin });
    if (answer.type === "file") return withPreviewHeaders(fileResponse(request, forwarded, site, answer, prefix));
    if (answer.type === "text") return withPreviewHeaders(new NextResponse(answer.body, { headers: { "content-type": answer.contentType } }));
    if (answer.type === "redirect") return withPreviewHeaders(NextResponse.redirect(answer.location.startsWith(`${previewOrigin}/`) ? new URL(`${prefix}${answer.location.slice(previewOrigin.length)}`, request.url) : answer.location, 307));
    return withPreviewHeaders(plainPage("Không tìm thấy tệp", "Bản nháp không có trang hoặc tệp này.", 404));
  } catch (error) {
    logger.error("Không mở được bản xem trước landing page.", { request, error });
    return withPreviewHeaders(plainPage("Chưa mở được bản xem trước", "Hãy thử lại sau ít phút.", 503));
  }
}
