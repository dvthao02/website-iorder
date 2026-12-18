import { z } from "zod";

import type { DashboardRange } from "../dashboard/dashboard-range";

// Phản hồi Umami v3 (self-hosted). Umami trả số dạng number hoặc chuỗi (bigint) tùy CSDL,
// nên coerce về number; trường thiếu coi là 0.
const count = z.coerce.number().int().nonnegative().catch(0);

export const umamiStatsSchema = z.object({
  pageviews: count,
  visitors: count,
  visits: count,
  bounces: count,
  totaltime: count,
  comparison: z.object({ pageviews: count, visitors: count, visits: count, bounces: count, totaltime: count }).partial().optional(),
});

const point = z.object({ x: z.string(), y: count });
export const umamiPageviewsSchema = z.object({ pageviews: z.array(point), sessions: z.array(point) });
export const umamiMetricsSchema = z.array(z.object({ x: z.string().nullable().transform((value) => value ?? ""), y: count }));

export type AnalyticsTotals = {
  /** Số người truy cập khác nhau (phiên). */
  visitors: number;
  /** Số lượt truy cập. */
  visits: number;
  /** Số lượt xem trang. */
  pageviews: number;
  /** Tỉ lệ thoát, 0–1; null khi chưa có lượt truy cập. */
  bounceRate: number | null;
  /** Thời gian trung bình mỗi lượt truy cập (giây); null khi chưa có lượt truy cập. */
  averageVisitSeconds: number | null;
};

export type AnalyticsOverview =
  | { connection: "not_connected"; periodDays: DashboardRange }
  | { connection: "error"; periodDays: DashboardRange; message: string }
  | {
    connection: "connected";
    periodDays: DashboardRange;
    totals: AnalyticsTotals;
    /** Cùng chỉ số của khoảng liền trước có cùng độ dài, để so sánh. */
    previous: AnalyticsTotals;
    /** Lượt xem và người truy cập theo ngày (giờ Việt Nam), đủ số ngày đã chọn kể cả ngày 0. */
    daily: Array<{ date: string; pageviews: number; visitors: number }>;
    /** Trang được xem nhiều nhất (đếm theo người truy cập). */
    topPages: Array<{ path: string; visitors: number }>;
    /** Tên nội dung theo đường dẫn của topPages, Backend tra ở CMS; thiếu thì hiện đường dẫn. */
    pageTitles?: Record<string, string>;
  };

// Phản hồi /sessions của Umami v3: danh sách người truy cập (phiên) gần nhất. Umami không lưu và không trả địa chỉ IP (chỉ băm để nhận ra phiên),
// nên chỉ có vị trí (quốc gia/tỉnh/thành, suy từ IP rồi bỏ IP), thiết bị, trình duyệt, hệ điều hành. Mọi trường chữ có thể thiếu.
const text = z.string().nullable().optional().catch(null).transform((value) => value?.trim() || null);
export const umamiSessionItemSchema = z.object({
    id: z.string(),
    country: text,
    region: text,
    city: text,
    browser: text,
    os: text,
    device: text,
    language: text,
    screen: text,
    firstAt: z.string().nullable().optional().catch(null).transform((value) => value ?? null),
    lastAt: z.string().nullable().optional().catch(null).transform((value) => value ?? null),
    visits: count,
    views: count,
  });
export const umamiSessionsSchema = z.object({ data: z.array(umamiSessionItemSchema) });
/** /sessions có phân trang phía máy chủ: `count` là tổng số phiên khớp bộ lọc. */
export const umamiSessionsPageSchema = z.object({ data: z.array(umamiSessionItemSchema), count, page: count, pageSize: count });

export type AnalyticsBreakdownItem = {
  /** Giá trị thô của Umami (mã quốc gia "VN", "desktop", tên trình duyệt…); chuỗi rỗng là truy cập trực tiếp (nguồn) hoặc không xác định. */
  value: string;
  visitors: number;
};

export type AnalyticsVisitor = {
  id: string;
  country: string | null;
  region: string | null;
  city: string | null;
  browser: string | null;
  os: string | null;
  device: string | null;
  language: string | null;
  screen: string | null;
  /** Thời điểm đầu và cuối của phiên (chuỗi ISO). Không đặt tên kết thúc bằng "At": CMS tự đổi khóa đó thành Date (revive-dates). */
  firstSeen: string | null;
  lastSeen: string | null;
  visits: number;
  views: number;
};

/** Chi tiết người truy cập (nguồn, vị trí, thiết bị, người truy cập gần đây) cho trang Thống kê truy cập. */
export type AnalyticsDetails =
  | { connection: "not_connected"; periodDays: DashboardRange }
  | { connection: "error"; periodDays: DashboardRange; message: string }
  | {
    connection: "connected";
    periodDays: DashboardRange;
    referrers: AnalyticsBreakdownItem[];
    countries: AnalyticsBreakdownItem[];
    cities: AnalyticsBreakdownItem[];
    devices: AnalyticsBreakdownItem[];
    browsers: AnalyticsBreakdownItem[];
    systems: AnalyticsBreakdownItem[];
    /** Người truy cập mới nhất trong khoảng; một mục phần trên có thể rỗng khi Umami chưa nhận ra giá trị. */
    recentVisitors: AnalyticsVisitor[];
    /** Lượt xem trang theo giờ trong ngày (24 phần tử, giờ 0–23 theo giờ Việt Nam), cộng dồn cả khoảng đã chọn. */
    hourly: number[];
    /** Lượt xem trang theo thứ trong tuần (7 phần tử, thứ Hai đến Chủ nhật, giờ Việt Nam), cộng dồn cả khoảng đã chọn. */
    weekdays: number[];
    /** Một vài mục trên không lấy được (Umami từ chối loại số liệu đó); phần còn lại vẫn hiện. */
    unavailable: Array<"referrers" | "countries" | "cities" | "devices" | "browsers" | "systems" | "recentVisitors" | "hourly">;
  };
