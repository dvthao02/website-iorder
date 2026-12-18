import { z } from "zod";

import type { AnalyticsBreakdownItem, AnalyticsTotals, AnalyticsVisitor } from "./analytics.contract";
import { dayStart, vietnamDay, type AnalyticsQuery, type AnalyticsUnit } from "./analytics-query";

// Báo cáo theo tab của trang Thống kê truy cập. Mỗi tab chỉ tải phần số liệu của mình (lazy theo tab ở phía máy chủ).
// Tên trường không kết thúc bằng "At": CMS tự đổi khóa như vậy thành Date (revive-dates).

export type AnalyticsSection = "overview" | "sources" | "content" | "visitors";
export const analyticsSections: readonly AnalyticsSection[] = ["overview", "sources", "content", "visitors"];

export type TrendPoint = { /** Ngày đầu của nhóm (YYYY-MM-DD). */ date: string; /** Ngày cuối của nhóm, để ghi nhãn tuần/tháng. */ last: string; pageviews: number; visitors: number };

export type AnalyticsFilterOptions = { countries: AnalyticsBreakdownItem[]; referrers: AnalyticsBreakdownItem[] };

export type AnalyticsSessionsPage = { rows: AnalyticsVisitor[]; total: number; page: number; pageSize: number };
export type AnalyticsSessionsQuery = { page: number; pageSize: number; search: string };

type ReportBase = {
  query: AnalyticsQuery;
  /** Thời điểm lấy số liệu từ Umami (ISO); số liệu có thể là bản giữ tối đa 60 giây. */
  asOf: string;
  filterOptions: AnalyticsFilterOptions;
  /** Loại số liệu Umami không trả được (khác với "chưa có dữ liệu" hoặc bằng 0). */
  unavailable: string[];
  /** Tên nội dung theo đường dẫn (đã bỏ / cuối) cho các trang trong báo cáo, Backend tra ở CMS (page-titles.ts); thiếu thì hiện đường dẫn. */
  pageTitles?: Record<string, string>;
};

export type AnalyticsOverviewData = {
  section: "overview";
  totals: AnalyticsTotals;
  previous: AnalyticsTotals;
  /** Số liệu theo độ chi tiết đã chọn (ngày/tuần/tháng), đủ nhóm kể cả nhóm 0. */
  trend: TrendPoint[];
  topPages: AnalyticsBreakdownItem[];
  topSources: AnalyticsBreakdownItem[];
  devices: AnalyticsBreakdownItem[];
  systems: AnalyticsBreakdownItem[];
  browsers: AnalyticsBreakdownItem[];
};

export type AnalyticsSourcesData = {
  section: "sources";
  channels: AnalyticsBreakdownItem[];
  referrers: AnalyticsBreakdownItem[];
  utmSources: AnalyticsBreakdownItem[];
  utmMediums: AnalyticsBreakdownItem[];
  utmCampaigns: AnalyticsBreakdownItem[];
  countries: AnalyticsBreakdownItem[];
  cities: AnalyticsBreakdownItem[];
};

export type AnalyticsContentData = {
  section: "content";
  pages: AnalyticsBreakdownItem[];
  entries: AnalyticsBreakdownItem[];
  exits: AnalyticsBreakdownItem[];
};

export type AnalyticsVisitorsData = {
  section: "visitors";
  sessions: AnalyticsSessionsPage;
  /** Lượt xem theo thứ (hàng 0 = thứ Hai) và giờ (cột 0–23), giờ Việt Nam. */
  heatmap: number[][];
  /** Số ngày thực sự đã gộp vào biểu đồ nhiệt (Umami chỉ trả theo giờ cho từng đoạn tối đa 30 ngày). */
  heatmapDays: number;
};

export type AnalyticsReportData = AnalyticsOverviewData | AnalyticsSourcesData | AnalyticsContentData | AnalyticsVisitorsData;

export type AnalyticsReport =
  | { connection: "not_connected" }
  | { connection: "error"; message: string }
  | ({ connection: "connected" } & ReportBase & { data: AnalyticsReportData });

// Hành trình của một phiên (Umami /sessions/:id/activity): từng trang xem hoặc sự kiện theo thời gian.
export const umamiSessionActivitySchema = z.array(z.object({
  createdAt: z.string(),
  urlPath: z.string().nullable().optional().catch(null),
  urlQuery: z.string().nullable().optional().catch(null),
  referrerDomain: z.string().nullable().optional().catch(null),
  eventType: z.coerce.number().catch(1),
  eventName: z.string().nullable().optional().catch(null),
  hostname: z.string().nullable().optional().catch(null),
}));

export type AnalyticsJourneyStep = { time: string; path: string; query: string | null; referrer: string | null; /** Tên sự kiện tự đặt (hotline, Zalo…); null là lượt xem trang. */ event: string | null };
export type AnalyticsSessionDetail = { id: string; visitor: AnalyticsVisitor | null; steps: AnalyticsJourneyStep[]; /** Tên nội dung theo đường dẫn của các bước. */ pageTitles?: Record<string, string> };

const dayMilliseconds = 86_400_000;

/** Ngày đầu của tuần (thứ Hai) chứa ngày đó. */
function weekStart(date: string) {
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay();
  return vietnamDay(dayStart(date) - ((weekday + 6) % 7) * dayMilliseconds);
}

function monthStart(date: string) {
  return `${date.slice(0, 7)}-01`;
}

/**
 * Gộp số liệu theo ngày thành tuần hoặc tháng. Tuần bắt đầu từ thứ Hai, tháng theo lịch; nhóm đầu và cuối có thể chỉ gồm một phần
 * (ghi ở `last`). Người truy cập của nhóm là TỔNG người truy cập từng ngày nên có thể đếm một người nhiều lần: nhãn ở nơi hiển thị phải nói rõ
 * ("lượt người truy cập theo ngày") khi độ chi tiết là tuần/tháng.
 */
export function bucketTrend(daily: Array<{ date: string; pageviews: number; visitors: number }>, unit: AnalyticsUnit): TrendPoint[] {
  if (unit === "day") return daily.map((day) => ({ ...day, last: day.date }));
  const keyOf = unit === "week" ? weekStart : monthStart;
  const groups = new Map<string, TrendPoint>();
  for (const day of daily) {
    const key = keyOf(day.date);
    const group = groups.get(key);
    if (group) { group.pageviews += day.pageviews; group.visitors += day.visitors; group.last = day.date; }
    else groups.set(key, { date: day.date, last: day.date, pageviews: day.pageviews, visitors: day.visitors });
  }
  return [...groups.values()];
}

/** Điền đủ các ngày trong khoảng từ chuỗi Umami (bỏ ngày không có lượt). */
export function fillDaily(from: string, days: number, pageviews: Array<{ x: string; y: number }>, sessions: Array<{ x: string; y: number }>) {
  const views = new Map(pageviews.map((point) => [point.x.slice(0, 10), point.y]));
  const people = new Map(sessions.map((point) => [point.x.slice(0, 10), point.y]));
  return Array.from({ length: days }, (_, index) => {
    const date = vietnamDay(dayStart(from) + index * dayMilliseconds);
    return { date, pageviews: views.get(date) ?? 0, visitors: people.get(date) ?? 0 };
  });
}

/**
 * Biểu đồ nhiệt 7 (thứ) x 24 (giờ) từ chuỗi lượt xem theo giờ của Umami (x dạng "2026-12-01T17:00:00Z": giờ địa phương theo múi giờ đã gửi,
 * đuôi Z chỉ là định dạng). Hàng 0 là thứ Hai.
 */
export function heatmapFromHourly(points: Array<{ x: string; y: number }>): number[][] {
  const grid = Array.from({ length: 7 }, () => Array<number>(24).fill(0));
  for (const point of points) {
    const hour = Number(point.x.slice(11, 13));
    const weekday = new Date(`${point.x.slice(0, 10)}T00:00:00Z`).getUTCDay();
    if (!Number.isInteger(hour) || hour < 0 || hour > 23 || Number.isNaN(weekday)) continue;
    grid[(weekday + 6) % 7][hour] += point.y;
  }
  return grid;
}

/** Umami chỉ trả số liệu theo giờ khi khoảng không quá 30 ngày: khoảng dài hơn phải chia thành các đoạn liền nhau (tính từ cuối về đầu). */
export const hourlyWindowDays = 30;
export const maxHourlyWindows = 4;

export function hourlyWindows(from: string, to: string, now: number): { windows: Array<{ startAt: number; endAt: number }>; days: number } {
  const end = Math.min(dayStart(to) + dayMilliseconds - 1, now);
  const windows: Array<{ startAt: number; endAt: number }> = [];
  let cursor = end;
  const floor = dayStart(from);
  while (cursor >= floor && windows.length < maxHourlyWindows) {
    const startAt = Math.max(floor, cursor - hourlyWindowDays * dayMilliseconds + 1);
    windows.push({ startAt, endAt: cursor });
    cursor = startAt - 1;
  }
  const covered = windows.length ? Math.round((end - windows[windows.length - 1].startAt) / dayMilliseconds) + 1 : 0;
  return { windows, days: Math.min(covered, Math.round((end - floor) / dayMilliseconds) + 1) };
}

/** Cao điểm của biểu đồ nhiệt: ô lớn nhất và tổng; null khi chưa có lượt nào. */
export function heatmapPeak(grid: number[][]) {
  let total = 0;
  let best = { weekday: 0, hour: 0, value: 0 };
  grid.forEach((row, weekday) => row.forEach((value, hour) => { total += value; if (value > best.value) best = { weekday, hour, value }; }));
  return total > 0 ? { ...best, total } : null;
}

/** Biểu thức tìm kiếm của Umami cho danh sách phiên: bỏ ký tự điều khiển, cắt gọn. */
export function cleanSearch(value: string) {
  return value.replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 100);
}
