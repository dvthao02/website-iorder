import { z } from "zod";

// Phản hồi của Search Console API (Search Analytics). Chỉ đọc; trường thiếu coi là 0.
const metric = z.coerce.number().catch(0);
export const searchAnalyticsResponseSchema = z.object({
  rows: z.array(z.object({ keys: z.array(z.string()).default([]), clicks: metric, impressions: metric, ctr: metric, position: metric })).optional(),
});

export const siteListResponseSchema = z.object({
  siteEntry: z.array(z.object({ siteUrl: z.string(), permissionLevel: z.string().optional() })).optional(),
});

export const tokenResponseSchema = z.object({ access_token: z.string().min(1), expires_in: z.coerce.number().int().positive().catch(3600) });

/** Một cụm từ khách đã gõ trên Google và thấy website. `ctr` là 0–1; `position` là hạng trung bình (1 = đầu trang). */
export type SearchConsoleQuery = { query: string; clicks: number; impressions: number; ctr: number; position: number };

/** Cơ hội cải thiện: gần trang đầu (hạng 8–20) hoặc đã ở trang đầu nhưng ít người bấm. */
export type SearchConsoleOpportunity = SearchConsoleQuery & { reason: "near_page_one" | "low_ctr" };

export type SearchConsoleTotals = { clicks: number; impressions: number; ctr: number; position: number };

export type SearchConsoleOverview =
  | { connection: "not_configured" }
  | { connection: "error"; message: string }
  | {
    connection: "connected";
    /** Thuộc tính Search Console đang dùng (sc-domain:… hoặc https://…/). */
    property: string;
    /** Khoảng ngày đã lấy (Google trả dữ liệu trễ vài ngày). */
    period: { startDate: string; endDate: string };
    totals: SearchConsoleTotals;
    topQueries: SearchConsoleQuery[];
    opportunities: SearchConsoleOpportunity[];
  };

export type SearchConsolePageQueries =
  | { connection: "not_configured" }
  | { connection: "error"; message: string }
  | { connection: "connected"; period: { startDate: string; endDate: string }; queries: SearchConsoleQuery[] };

/**
 * Kết quả "Kiểm tra kết nối" (màn Cài đặt Google Search Console trong CMS và lệnh pnpm gsc:check). Không chứa khóa riêng hay mã truy cập;
 * `email` là địa chỉ công khai của tài khoản dịch vụ (người vận hành cần nó để thêm vào Search Console).
 */
export type SearchConsoleDiagnosis =
  | { configured: false }
  | {
    configured: true;
    /** Khóa được đặt bằng tệp (GOOGLE_SERVICE_ACCOUNT_FILE), nội dung JSON (GOOGLE_SERVICE_ACCOUNT_JSON) hay do Super Admin nhập ở CMS (đã mã hóa). */
    source: "file" | "json" | "cms" | "oauth";
    email?: string;
    /** Địa chỉ website đã khai ở Cài đặt "Tên miền & SEO". */
    websiteUrl: string | null;
    /** Các website tài khoản dịch vụ thấy trong Search Console. */
    sites: Array<{ siteUrl: string; permissionLevel?: string }>;
    /** Thuộc tính được dùng khi nối được. */
    property?: string;
    /** Thuộc tính do SEARCH_CONSOLE_PROPERTY (hoặc thuộc tính nhập ở CMS) ép dùng, không tự chọn theo địa chỉ website. */
    propertyFromSetting: boolean;
    period?: { startDate: string; endDate: string };
    /** Số cụm tìm kiếm mẫu Google trả về khi thử (0 = nối được nhưng chưa có số liệu). */
    sampleQueries?: number;
    /** Lý do chưa nối được, viết cho người vận hành. */
    problem?: string;
  };

/** Đường dẫn trang trên website (bắt đầu bằng /, không chứa địa chỉ đầy đủ) — dùng khi hỏi Google về một trang. */
export const searchConsolePagePathSchema = z.string().min(1).max(300).regex(/^\/[A-Za-z0-9\-._~%/]*$/, "Đường dẫn trang không hợp lệ.").refine((value) => !value.includes("//") && !value.includes(".."), "Đường dẫn trang không hợp lệ.");

// ── Báo cáo ở màn Google Search Console ─────────────────────────────────────

/** Một sơ đồ trang (sitemap) đã gửi: Google đọc lúc nào, bao nhiêu trang, có lỗi không. */
export type SearchConsoleSitemap = {
  path: string;
  lastSubmitted: string | null;
  lastDownloaded: string | null;
  isPending: boolean;
  errors: number;
  warnings: number;
  /** Số trang có trong sơ đồ (Google đếm, không tính ảnh). */
  submitted: number;
  /** Đây là sơ đồ trang hiện tại của website (siteUrl/sitemap.xml); sơ đồ khác thường là của website cũ. */
  current: boolean;
};

const count = z.coerce.number().int().catch(0);
export const sitemapListResponseSchema = z.object({
  sitemap: z.array(z.object({
    path: z.string(),
    lastSubmitted: z.string().optional(),
    lastDownloaded: z.string().optional(),
    isPending: z.boolean().optional(),
    errors: count.optional(),
    warnings: count.optional(),
    contents: z.array(z.object({ type: z.string().optional(), submitted: count.optional() })).optional(),
  })).optional(),
});

/** Một trang trong bảng "trang được thấy nhiều nhất": `path` là đường dẫn trên website (hoặc địa chỉ đầy đủ nếu khác tên miền). */
export type SearchConsolePageRow = { path: string; clicks: number; impressions: number; ctr: number; position: number };

/** Khoảng xem báo cáo ở màn Google Search Console (ngày); mặc định 28 như Google. */
export const searchConsoleRangeDays = [7, 28, 90, 180, 365] as const;
export type SearchConsoleRangeDays = (typeof searchConsoleRangeDays)[number];
export const searchConsoleRangeSchema = z.coerce.number().int().refine((value): value is SearchConsoleRangeDays => (searchConsoleRangeDays as readonly number[]).includes(value));
/** Một ngày trong biểu đồ: lượt bấm, lượt hiện, tỉ lệ bấm (0–1), hạng trung bình (0 = ngày không có lượt hiện). */
export type SearchConsoleDay = { date: string; clicks: number; impressions: number; ctr: number; position: number };

export type SearchConsoleReport =
  | { connection: "not_configured" }
  | { connection: "error"; message: string }
  | {
    connection: "connected";
    property: string;
    /** Số ngày của khoảng (searchConsoleRangeDays). */
    days: number;
    period: { startDate: string; endDate: string };
    totals: SearchConsoleTotals;
    /** Khoảng cùng độ dài liền trước để so sánh. */
    previous: SearchConsoleTotals;
    /** Mỗi ngày trong khoảng (ngày không có dữ liệu là 0). */
    daily: SearchConsoleDay[];
    topQueries: SearchConsoleQuery[];
    topPages: SearchConsolePageRow[];
    opportunities: SearchConsoleOpportunity[];
    sitemaps: SearchConsoleSitemap[];
    /** Không đọc được danh sách sơ đồ trang (phần còn lại vẫn có). */
    sitemapProblem?: string;
    /** Lúc lấy số liệu này từ Google (ISO); báo cáo được nhớ tạm nên có thể sớm hơn lúc mở màn. */
    fetchedAt?: string;
  };

/**
 * Tình trạng một trang trên Google (URL Inspection API), gom về 6 nhóm dễ hiểu:
 * đã có trên Google · Google đã đọc nhưng chưa đưa lên · Google biết nhưng chưa đọc · Google chưa biết · Google không đưa lên (noindex, trùng, chuyển hướng…) · đọc bị lỗi.
 */
export const searchConsoleIndexStatuses = ["indexed", "crawled_not_indexed", "discovered_not_indexed", "unknown", "excluded", "error"] as const;
export type SearchConsoleIndexStatus = (typeof searchConsoleIndexStatuses)[number];

export const searchConsoleIndexItemSchema = z.object({
  url: z.string(),
  path: z.string(),
  status: z.enum(searchConsoleIndexStatuses),
  /** Lời Google (đã dịch nếu biết), ví dụ "Trang có thẻ noindex". */
  coverage: z.string(),
  lastCrawlAt: z.string().nullable(),
  /** Google chọn trang khác làm bản chính (canonical) thay cho trang này. */
  googleCanonical: z.string().nullable(),
  /** Lúc hỏi riêng trang này (nút Kiểm tra lại từng trang); không có thì theo lúc hỏi của cả lần (checkedAt của báo cáo). */
  checkedAt: z.string().optional(),
});
export type SearchConsoleIndexItem = z.infer<typeof searchConsoleIndexItemSchema>;

export const searchConsoleIndexReportSchema = z.object({
  checkedAt: z.string(),
  property: z.string(),
  /** Số trang trong sơ đồ trang (có thể nhiều hơn số đã hỏi nếu vượt giới hạn mỗi lần). */
  total: z.number().int().nonnegative(),
  items: z.array(searchConsoleIndexItemSchema),
  /** Số trang hỏi Google không được (lỗi mạng, giới hạn lượt gọi). */
  failed: z.number().int().nonnegative().default(0),
  /** Các lần hỏi trước (cả lần này), cũ trước: số trang theo nhóm, để vẽ diễn biến theo thời gian. Tối đa searchConsoleIndexHistoryLimit lần. */
  history: z.array(z.object({ checkedAt: z.string(), counts: z.record(z.string(), z.number().int().nonnegative()) })).default([]),
  /** Địa chỉ trong sơ đồ trang chưa có câu trả lời của Google (vượt giới hạn mỗi lần hoặc Google chưa trả lời): hiện là "Chưa kiểm tra". */
  unchecked: z.array(z.string()).default([]),
});
export const searchConsoleIndexHistoryLimit = 120;
export type SearchConsoleIndexReport = z.infer<typeof searchConsoleIndexReportSchema>;

/** Hai lần hỏi Google tình trạng từng trang cách nhau ít nhất chừng này phút (Google giới hạn 2.000 lượt mỗi ngày). */
export const searchConsoleIndexCheckGapMinutes = 30;

/** Kiểm tra riêng vài trang (chọn trong bảng URL): tối đa chừng này trang mỗi lần bấm. */
export const searchConsoleInspectBatchLimit = 20;
export const searchConsoleInspectRequestSchema = z.object({
  urls: z.array(z.string().trim().url().max(2_000)).min(1, "Chọn ít nhất một trang.").max(searchConsoleInspectBatchLimit, `Mỗi lần kiểm tra tối đa ${searchConsoleInspectBatchLimit} trang.`),
});
