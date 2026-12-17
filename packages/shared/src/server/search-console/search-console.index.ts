import { z } from "zod";

import type { SearchConsoleIndexItem, SearchConsoleIndexStatus } from "./search-console.contract";

// Đọc kết quả "Kiểm tra URL" (URL Inspection API) của Google và sơ đồ trang của website. Hàm thuần, không gọi mạng.

export const urlInspectionEndpoint = "https://searchconsole.googleapis.com/v1/urlInspection/index:inspect";

export const urlInspectionResponseSchema = z.object({
  inspectionResult: z.object({
    indexStatusResult: z.object({
      verdict: z.string().optional(),
      coverageState: z.string().optional(),
      indexingState: z.string().optional(),
      pageFetchState: z.string().optional(),
      lastCrawlTime: z.string().optional(),
      googleCanonical: z.string().optional(),
      userCanonical: z.string().optional(),
    }).optional(),
  }).optional(),
});

/** Lời Google (tiếng Anh, hỏi bằng languageCode en-US cho ổn định) → tiếng Việt cho người vận hành. */
const coverageLabels: Array<[RegExp, string]> = [
  [/^submitted and indexed/i, "Đã gửi và đã có trên Google"],
  [/^indexed, not submitted/i, "Đã có trên Google (không nằm trong sơ đồ trang)"],
  [/^indexed, though blocked/i, "Đã có trên Google dù robots.txt chặn"],
  [/^crawled - currently not indexed/i, "Google đã đọc nhưng chưa đưa lên kết quả"],
  [/^discovered - currently not indexed/i, "Google biết trang nhưng chưa đọc"],
  [/^url is unknown to google/i, "Google chưa biết trang này"],
  [/noindex/i, "Trang có thẻ noindex (tự chặn Google)"],
  [/^page with redirect/i, "Trang chuyển hướng sang địa chỉ khác"],
  [/^alternate page with proper canonical/i, "Trang phụ, đã trỏ về trang chính đúng cách"],
  [/^duplicate, google chose different canonical/i, "Trùng nội dung: Google chọn trang khác làm bản chính"],
  [/^duplicate without user-selected canonical/i, "Trùng nội dung, chưa chọn trang chính"],
  [/^duplicate, submitted url not selected/i, "Trùng nội dung: Google không chọn trang này"],
  [/not found \(404\)/i, "Không tìm thấy trang (404)"],
  [/^soft 404/i, "Trang gần như trống (Google coi như 404)"],
  [/blocked by robots\.txt/i, "Bị robots.txt chặn"],
  [/server error/i, "Lỗi máy chủ khi Google đọc (5xx)"],
  [/^redirect error/i, "Lỗi chuyển hướng"],
  [/access forbidden \(403\)/i, "Bị từ chối truy cập (403)"],
  [/unauthorized request \(401\)/i, "Cần đăng nhập mới xem được (401)"],
  [/4xx/i, "Lỗi 4xx khi Google đọc"],
];

export function coverageLabel(raw: string | undefined) {
  if (!raw) return "Google chưa trả lời";
  return coverageLabels.find(([pattern]) => pattern.test(raw))?.[1] ?? raw;
}

const failedFetch = new Set(["SOFT_404", "BLOCKED_ROBOTS_TXT", "NOT_FOUND", "ACCESS_DENIED", "SERVER_ERROR", "REDIRECT_ERROR", "ACCESS_FORBIDDEN", "BLOCKED_4XX", "INTERNAL_CRAWL_ERROR", "INVALID_URL"]);

/** Gom kết quả của Google về 6 nhóm (xem searchConsoleIndexStatuses). */
export function classifyInspection(result: z.infer<typeof urlInspectionResponseSchema>): SearchConsoleIndexStatus {
  const status = result.inspectionResult?.indexStatusResult;
  const coverage = status?.coverageState ?? "";
  if (status?.verdict === "PASS" || /^(submitted and indexed|indexed,)/i.test(coverage)) return "indexed";
  if (/^crawled - currently not indexed/i.test(coverage)) return "crawled_not_indexed";
  if (/^discovered - currently not indexed/i.test(coverage)) return "discovered_not_indexed";
  if (/^url is unknown to google/i.test(coverage) || !coverage) return "unknown";
  if (failedFetch.has(status?.pageFetchState ?? "") || /(404|5xx|server error|redirect error|403|401|4xx)/i.test(coverage)) return "error";
  return "excluded";
}

/** Kết quả một trang, gọn để lưu. `origin` để đổi địa chỉ đầy đủ thành đường dẫn trên website. */
export function toIndexItem(url: string, origin: string, result: z.infer<typeof urlInspectionResponseSchema>): SearchConsoleIndexItem {
  const status = result.inspectionResult?.indexStatusResult;
  const googleCanonical = status?.googleCanonical && status.userCanonical && status.googleCanonical !== status.userCanonical && status.googleCanonical !== url ? status.googleCanonical : null;
  return { url, path: pathOf(url, origin), status: classifyInspection(result), coverage: coverageLabel(status?.coverageState), lastCrawlAt: status?.lastCrawlTime ?? null, googleCanonical };
}

/** Đường dẫn trên website (bỏ phần tên miền); địa chỉ khác tên miền giữ nguyên. */
export function pathOf(url: string, origin: string) {
  return url.startsWith(origin) ? url.slice(origin.length) || "/" : url;
}

/** Các địa chỉ <loc> trong sơ đồ trang; `kind` cho biết đây là sơ đồ trang hay mục lục của nhiều sơ đồ trang. */
export function parseSitemapXml(xml: string): { kind: "urlset" | "index"; locations: string[] } {
  const kind = /<sitemapindex[\s>]/i.test(xml) ? "index" : "urlset";
  const locations = [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)].map((match) => match[1].replace(/&amp;/g, "&"));
  return { kind, locations: [...new Set(locations)] };
}

/** Chạy `task` cho từng phần tử, tối đa `limit` việc cùng lúc, giữ đúng thứ tự kết quả. */
export async function mapWithLimit<T, R>(items: readonly T[], limit: number, task: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next;
      next += 1;
      results[index] = await task(items[index]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}
