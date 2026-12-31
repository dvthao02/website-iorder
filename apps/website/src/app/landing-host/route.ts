import { rewritePreviewUrls } from "@iorder/shared/server/landing-sites/landing-request";
import { landingContentType } from "@iorder/shared/server/landing-sites/landing-sites.contract";
import { serverOriginHeaders } from "@iorder/shared/server/publishing/cache-invalidation";
import { logger } from "@iorder/shared/server/shared/logger";
import { landingTargetHeader, readLandingTarget } from "@/lib/landing-target";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const backendUrl = (process.env.BACKEND_URL ?? "http://localhost:3002").replace(/\/$/, "");
// Bộ đệm dữ liệu của Next chỉ nhận mục dưới 2 MB; nội dung theo mã băm không bao giờ đổi nên giữ lâu được.
const maxCachedBytes = 1_500_000;

const hasSameTag = (request: Request, etag: string) => Boolean(request.headers.get("if-none-match")?.split(",").some((value) => value.trim().replace(/^W\//, "") === etag));

/** Bản xem trước: đổi địa chỉ gốc trong HTML/CSS nên không còn đúng mã băm và dung lượng ban đầu. */
async function previewResponse(response: Response, headers: Headers, status: number, contentType: string, prefix: string) {
  headers.delete("etag");
  headers.delete("accept-ranges");
  return new Response(rewritePreviewUrls(await response.text(), contentType.startsWith("text/html") ? "html" : "css", prefix), { status, headers });
}

/** Trả một tệp của landing page. Chỉ proxy.ts gọi tới đây (rewrite kèm tiêu đề nội bộ), khách không mở thẳng được. */
export async function GET(request: Request) {
  const target = readLandingTarget(request.headers.get(landingTargetHeader));
  const contentType = target && landingContentType(target.path);
  if (!target || !contentType) return new Response("Not found", { status: 404 });

  const etag = `"${target.sha256}"`;
  const isCode = /^(?:text\/(?:html|css|javascript)|application\/)/.test(contentType);
  // HTML/CSS/JS luôn hỏi lại (304 rất nhẹ) để xuất bản xong khách thấy ngay, không lẫn trang mới với giao diện cũ.
  const headers = new Headers({ "content-type": contentType, etag, "cache-control": isCode ? "public, no-cache" : "public, max-age=3600", "accept-ranges": "bytes", "x-content-type-options": "nosniff" });
  if (target.status === 200 && !target.previewPrefix && hasSameTag(request, etag)) return new Response(null, { status: 304, headers });

  const range = target.status === 200 ? request.headers.get("range") : null;
  try {
    const response = await fetch(`${backendUrl}/api/v1/public/landing/blob/${target.siteId}/${target.sha256}`, {
      headers: { ...serverOriginHeaders(process.env.PUBLISH_WEB_REVALIDATE_SECRET), ...(range ? { range } : {}) },
      signal: AbortSignal.timeout(60_000),
      ...(range || target.size > maxCachedBytes ? { cache: "no-store" } : { cache: "force-cache", next: { revalidate: false } }),
    });
    if (response.status === 416) return new Response(null, { status: 416, headers: { "content-range": `bytes */${target.size}` } });
    if (!response.ok) throw new Error(`Backend trả mã ${response.status}.`);
    if (target.previewPrefix && /^text\/(?:html|css)/.test(contentType)) return previewResponse(response, headers, target.status, contentType, target.previewPrefix);
    for (const name of ["content-range", "content-length"]) { const value = response.headers.get(name); if (value) headers.set(name, value); }
    return new Response(response.body, { status: response.status === 206 ? 206 : target.status, headers });
  } catch (error) {
    logger.error("Không đọc được tệp landing page.", { request, siteId: target.siteId, path: target.path, error });
    return new Response("Tạm thời chưa tải được nội dung. Vui lòng thử lại.", { status: 502, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }
}
