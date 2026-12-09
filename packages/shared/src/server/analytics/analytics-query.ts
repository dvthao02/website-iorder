import { dashboardRanges, type DashboardRange } from "../dashboard/dashboard-range";

// Bộ lọc dùng chung của trang Thống kê truy cập: khoảng thời gian (có sẵn hoặc tùy chọn), nguồn, thiết bị, quốc gia, đường dẫn và độ chi tiết của biểu đồ.
// Mọi giá trị đến từ địa chỉ URL nên đều được kiểm tra chặt rồi mới gửi sang Umami; giá trị sai bị bỏ, không báo lỗi.

export const analyticsDevices = ["desktop", "laptop", "mobile", "tablet"] as const;
export const analyticsUnits = ["day", "week", "month"] as const;
export type AnalyticsUnit = (typeof analyticsUnits)[number];

/** Số ngày tối đa của khoảng tùy chọn (Umami giữ dữ liệu lâu hơn nhưng truy vấn quá dài làm trang chậm). */
export const maxCustomRangeDays = 366;

export type AnalyticsFilters = {
  /** Mã quốc gia hai chữ in hoa. */
  country?: string;
  device?: string;
  /** Tên miền nguồn truy cập (không có giao thức). */
  referrer?: string;
  /** Đường dẫn chứa chuỗi này. */
  path?: string;
};

export type AnalyticsQuery = {
  /** Ngày đầu và ngày cuối (YYYY-MM-DD, giờ Việt Nam), gồm cả hai ngày. */
  from: string;
  to: string;
  days: number;
  /** Mức 7/30/90 ngày đã chọn; null khi dùng khoảng tùy chọn. */
  preset: DashboardRange | null;
  filters: AnalyticsFilters;
  unit: AnalyticsUnit;
  /** Hiện so sánh với kỳ liền trước cùng độ dài. */
  compare: boolean;
};

type Params = Record<string, string | string[] | undefined>;

const dayMilliseconds = 86_400_000;
const vietnamOffsetMilliseconds = 7 * 3_600_000;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;

/** Ngày (YYYY-MM-DD, giờ Việt Nam) của một thời điểm. */
export function vietnamDay(instant: number) {
  return new Date(instant + vietnamOffsetMilliseconds).toISOString().slice(0, 10);
}

/** Mốc 0h giờ Việt Nam (mili-giây UTC) của một ngày YYYY-MM-DD. */
export function dayStart(date: string) {
  return Date.parse(`${date}T00:00:00+07:00`);
}

function addDays(date: string, days: number) {
  return vietnamDay(dayStart(date) + days * dayMilliseconds);
}

function first(value: string | string[] | undefined) {
  return (Array.isArray(value) ? value[0] : value)?.trim() || undefined;
}

function validDate(value: string | undefined) {
  if (!value || !datePattern.test(value)) return undefined;
  const parsed = Date.parse(`${value}T00:00:00Z`);
  return Number.isNaN(parsed) || new Date(parsed).toISOString().slice(0, 10) !== value ? undefined : value;
}

/** Độ chi tiết mặc định theo độ dài khoảng: ngày cho tối đa 31 ngày, tuần tới 180 ngày, còn lại là tháng. */
export function defaultUnit(days: number): AnalyticsUnit {
  return days <= 31 ? "day" : days <= 180 ? "week" : "month";
}

export function parseAnalyticsFilters(params: Params): AnalyticsFilters {
  const filters: AnalyticsFilters = {};
  const country = first(params.country)?.toUpperCase();
  if (country && /^[A-Z]{2}$/.test(country)) filters.country = country;
  const device = first(params.device)?.toLowerCase();
  if (device && (analyticsDevices as readonly string[]).includes(device)) filters.device = device;
  const referrer = first(params.source)?.toLowerCase();
  if (referrer && /^[a-z0-9][a-z0-9.-]{0,198}$/.test(referrer)) filters.referrer = referrer;
  // Đường dẫn: chỉ ký tự thường gặp trong URL (không có dấu ~ đầu để người dùng không tự đổi kiểu so khớp của Umami).
  const path = first(params.path);
  if (path && path.length <= 200 && /^[\w\-./%]+$/.test(path)) filters.path = path;
  return filters;
}

/**
 * Đọc khoảng thời gian và bộ lọc từ tham số URL. `range` là 7/30/90 hoặc "custom" (kèm `from`, `to`); khoảng tùy chọn sai
 * (ngày lạ, đảo ngược, ở tương lai, dài quá 366 ngày) thì dùng mức mặc định 30 ngày thay vì báo lỗi.
 */
export function parseAnalyticsQuery(params: Params, now: Date = new Date()): AnalyticsQuery {
  const today = vietnamDay(now.getTime());
  const filters = parseAnalyticsFilters(params);
  const compare = first(params.compare) !== "off";
  const range = first(params.range);

  let from: string | undefined;
  let to: string | undefined;
  let preset: DashboardRange | null = null;
  if (range === "custom") {
    const start = validDate(first(params.from));
    const end = validDate(first(params.to));
    if (start && end && start <= end && end <= today) {
      const length = Math.round((dayStart(end) - dayStart(start)) / dayMilliseconds) + 1;
      if (length <= maxCustomRangeDays) { from = start; to = end; }
    }
  }
  if (!from || !to) {
    const days = dashboardRanges.find((candidate) => String(candidate) === range) ?? 30;
    preset = days;
    to = today;
    from = addDays(today, -(days - 1));
  }
  const days = Math.round((dayStart(to) - dayStart(from)) / dayMilliseconds) + 1;
  const requestedUnit = first(params.unit);
  const unit = (analyticsUnits as readonly string[]).includes(requestedUnit ?? "") ? requestedUnit as AnalyticsUnit : defaultUnit(days);
  return { from, to, days, preset, filters, unit, compare };
}

/** Mốc bắt đầu/kết thúc (mili-giây UTC) gửi cho Umami: từ 0h ngày đầu đến hết ngày cuối, kẹp ở hiện tại khi ngày cuối là hôm nay. */
export function queryTimestamps(query: Pick<AnalyticsQuery, "from" | "to">, now: Date = new Date()) {
  const startAt = dayStart(query.from);
  const endAt = Math.min(dayStart(query.to) + dayMilliseconds - 1, now.getTime());
  return { startAt, endAt };
}

/** Tham số bộ lọc theo tên của Umami; đường dẫn dùng "~" để so khớp "chứa". */
export function umamiFilterParams(filters: AnalyticsFilters): Record<string, string> {
  return {
    ...(filters.country ? { country: filters.country } : {}),
    ...(filters.device ? { device: filters.device } : {}),
    ...(filters.referrer ? { referrer: filters.referrer } : {}),
    ...(filters.path ? { path: `~${filters.path}` } : {}),
  };
}

/** Đưa truy vấn về tham số URL (bỏ giá trị mặc định cho địa chỉ gọn). */
export function analyticsQueryToParams(query: AnalyticsQuery): URLSearchParams {
  const params = new URLSearchParams();
  if (query.preset === null) { params.set("range", "custom"); params.set("from", query.from); params.set("to", query.to); }
  else if (query.preset !== 30) params.set("range", String(query.preset));
  if (!query.compare) params.set("compare", "off");
  if (query.unit !== defaultUnit(query.days)) params.set("unit", query.unit);
  if (query.filters.country) params.set("country", query.filters.country);
  if (query.filters.device) params.set("device", query.filters.device);
  if (query.filters.referrer) params.set("source", query.filters.referrer);
  if (query.filters.path) params.set("path", query.filters.path);
  return params;
}
