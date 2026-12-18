import { getCmsSecret } from "../secrets/secrets";
import { getPublishingConfig } from "../settings/publishing.service";
import { searchConsoleOAuthSession } from "./search-console.connect";
import { parseSitemapXml } from "./search-console.index";
import { recordSitemapRemoval, searchConsoleIndexReportStore } from "./search-console.report.repository";
import { createSearchConsoleService, defaultReadFile } from "./search-console.service";

export { SearchConsoleCheckError } from "./search-console.service";
export type { SearchConsoleIndexReport, SearchConsoleReport } from "./search-console.contract";
export type { SearchConsoleOverview, SearchConsolePageQueries, SearchConsoleQuery, SearchConsoleOpportunity } from "./search-console.contract";

// Cấu hình thật: khóa tài khoản dịch vụ từ GOOGLE_SERVICE_ACCOUNT_JSON hoặc GOOGLE_SERVICE_ACCOUNT_FILE (xem .env.example);
// chưa đặt thì mọi hàm trả `not_configured` và không gọi ra ngoài. Địa chỉ website lấy từ Cài đặt "Tên miền & SEO".
const service = createSearchConsoleService({
  fetch: (...args) => fetch(...args),
  env: process.env,
  now: () => new Date(),
  readFile: defaultReadFile,
  siteUrl: async () => (await getPublishingConfig()).siteUrl,
  // Khóa nhập ở CMS (đã mã hóa trong database); chỉ dùng khi biến môi trường chưa đặt.
  cmsSecret: getCmsSecret,
  // Kết nối bằng "Đăng nhập Google" ở màn Google Search Console: dùng trước khóa nhập ở CMS.
  oauthSession: searchConsoleOAuthSession,
  indexReportStore: searchConsoleIndexReportStore,
  sitemapUrls,
});

/** Địa chỉ các trang trong sơ đồ trang công khai (mở cả sơ đồ con nếu là mục lục, tối đa 10). */
async function sitemapUrls(site: string) {
  const read = async (url: string) => {
    const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(10_000), headers: { accept: "application/xml,text/xml" } });
    if (!response.ok) throw new Error(`sitemap HTTP ${response.status}`);
    return parseSitemapXml(await response.text());
  };
  const root = await read(new URL("/sitemap.xml", site).toString());
  if (root.kind === "urlset") return root.locations;
  const children = await Promise.all(root.locations.slice(0, 10).map((url) => read(url).then((sitemap) => sitemap.locations, () => [])));
  return [...new Set(children.flat())];
}

/** Tổng quan 28 ngày: tổng lượt hiện/bấm, cụm hay gõ nhất và cơ hội cải thiện. Chỉ đọc. */
export const getSearchConsoleOverview = service.getOverview;
/** Các cụm khách gõ để thấy một trang (đường dẫn công khai). */
export const getSearchConsolePageQueries = service.getPageQueries;
/** Chẩn đoán cấu hình (lệnh pnpm gsc:check). */
export const diagnoseSearchConsole = service.diagnose;
/** Báo cáo cho màn Google Search Console (số liệu, theo ngày, cụm/trang hàng đầu, sơ đồ trang). Chỉ đọc. */
export const getSearchConsoleReport = service.getReport;
/** Hỏi Google tình trạng từng trang trong sơ đồ trang rồi lưu lại (tối đa một lần mỗi 30 phút). */
export const checkSearchConsoleIndex = service.checkIndex;
/** Như checkSearchConsoleIndex nhưng dùng chung lần hỏi đang chạy, để route trả lời sớm rồi CMS hỏi lại trạng thái. */
export const startSearchConsoleIndexCheck = service.startIndexCheck;
/** Đang hỏi cả sơ đồ trang không, và lỗi của lần hỏi gần nhất. */
export const getSearchConsoleIndexCheckState = service.indexCheckState;
/** Hỏi Google riêng vài trang (tối đa 20) rồi ghép vào lần hỏi đã lưu. */
export const inspectSearchConsolePages = service.inspectPages;
/** Kết quả lần hỏi gần nhất (null nếu chưa hỏi). */
export const getSearchConsoleIndexReport = service.getIndexReport;
/** Tình trạng trên Google của một trang (từ lần hỏi gần nhất). */
export const getSearchConsolePageIndex = service.getPageIndex;
/** Gỡ sơ đồ trang cũ (không phải sitemap.xml hiện tại) khỏi Search Console. */
export async function removeSearchConsoleSitemap(path: string, userId: string) {
  await service.removeSitemap(path);
  await recordSitemapRemoval(userId, path);
}
