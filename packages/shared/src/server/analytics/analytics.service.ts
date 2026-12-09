import { z } from "zod";

import { umamiMetricsSchema, umamiPageviewsSchema, umamiSessionItemSchema, umamiSessionsPageSchema, umamiSessionsSchema, umamiStatsSchema, type AnalyticsBreakdownItem, type AnalyticsDetails, type AnalyticsOverview, type AnalyticsTotals, type AnalyticsVisitor } from "./analytics.contract";
import { getCmsSecret } from "../secrets/secrets";
import { getTrackedHostname } from "./tracked-hostname";
import { logger } from "../shared/logger";
import type { DashboardRange } from "../dashboard/dashboard-range";
import { queryTimestamps, umamiFilterParams, type AnalyticsQuery } from "./analytics-query";
import { bucketTrend, cleanSearch, fillDaily, heatmapFromHourly, hourlyWindows, umamiSessionActivitySchema, type AnalyticsReport, type AnalyticsReportData, type AnalyticsSection, type AnalyticsSessionDetail, type AnalyticsSessionsQuery } from "./analytics-report";

export type { AnalyticsBreakdownItem, AnalyticsDetails, AnalyticsOverview, AnalyticsTotals, AnalyticsVisitor } from "./analytics.contract";

const defaultPeriodDays: DashboardRange = 7;
const dayMilliseconds = 86_400_000;
// Việt Nam không có giờ mùa hè: UTC+7 cố định, nên mốc đầu ngày tính được không cần thư viện múi giờ.
const vietnamOffsetMilliseconds = 7 * 3_600_000;
const timezone = "Asia/Ho_Chi_Minh";
const requestTimeoutMilliseconds = 4_000;

type AnalyticsDependencies = {
  fetch: typeof fetch;
  env: Record<string, string | undefined>;
  now: () => Date;
  /** Biến kết nối Umami do Super Admin nhập ở CMS; chỉ dùng cho biến môi trường chưa đặt (biến môi trường luôn thắng). */
  cmsSecret?: (key: UmamiSecretKey) => Promise<string | undefined>;
};

type UmamiSecretKey = "umami_api_url" | "umami_api_key" | "umami_website_id";

type UmamiConfig = { apiUrl: string; apiKey: string; websiteId: string; /** Chỉ tính lượt ở tên miền này (ANALYTICS_HOSTNAME); không có thì tính tất cả. */ hostname: string | null };

function readConfig(env: AnalyticsDependencies["env"], stored: Partial<Record<UmamiSecretKey, string>>): UmamiConfig | undefined {
  const apiUrl = (env.UMAMI_API_URL?.trim() || stored.umami_api_url?.trim())?.replace(/\/$/, "");
  const apiKey = env.UMAMI_API_KEY?.trim() || stored.umami_api_key?.trim();
  const websiteId = env.UMAMI_WEBSITE_ID?.trim() || stored.umami_website_id?.trim();
  if (!apiUrl || !apiKey || !websiteId || !z.string().uuid().safeParse(websiteId).success) return undefined;
  return { apiUrl, apiKey, websiteId, hostname: getTrackedHostname(env) };
}

function totalsFrom(stats: { pageviews?: number; visitors?: number; visits?: number; bounces?: number; totaltime?: number }): AnalyticsTotals {
  const visits = stats.visits ?? 0;
  return {
    visitors: stats.visitors ?? 0,
    visits,
    pageviews: stats.pageviews ?? 0,
    bounceRate: visits > 0 ? Math.min(1, (stats.bounces ?? 0) / visits) : null,
    averageVisitSeconds: visits > 0 ? Math.round((stats.totaltime ?? 0) / visits) : null,
  };
}

/** Ngày (YYYY-MM-DD, giờ Việt Nam) của một thời điểm. */
function vietnamDate(instant: number) {
  return new Date(instant + vietnamOffsetMilliseconds).toISOString().slice(0, 10);
}

/**
 * Chuỗi lượt xem theo giờ của Umami (x dạng "2026-12-01T17:00:00Z": giờ địa phương theo múi giờ đã gửi, đuôi Z chỉ là định dạng; giờ không có lượt bị bỏ)
 * gộp thành 24 ô theo giờ trong ngày và 7 ô theo thứ (thứ Hai đầu tiên).
 */
export function foldHourlySeries(points: Array<{ x: string; y: number }>) {
  const hourly = Array<number>(24).fill(0);
  const weekdays = Array<number>(7).fill(0);
  for (const point of points) {
    const hour = Number(point.x.slice(11, 13));
    const day = new Date(`${point.x.slice(0, 10)}T00:00:00Z`).getUTCDay();
    if (!Number.isInteger(hour) || hour < 0 || hour > 23 || Number.isNaN(day)) continue;
    hourly[hour] += point.y;
    weekdays[(day + 6) % 7] += point.y;
  }
  return { hourly, weekdays };
}

const topPagesLimit = 8;
// Đường dẫn nội bộ không phải trang khách xem (khung xem trước CMS, API, thống kê): không đưa vào "Trang xem nhiều nhất",
// kể cả lượt đã ghi từ trước khi website thôi nạp Umami ở bản xem trước.
const internalPathPrefixes = ["/cms-preview", "/api", "/admin", "/stats"];
export const isInternalPath = (path: string) => internalPathPrefixes.some((prefix) => path === prefix || path.startsWith(`${prefix}/`) || path.startsWith(`${prefix}?`));

export function createAnalyticsService({ fetch: fetcher, env, now, cmsSecret }: AnalyticsDependencies) {
  const envNames: Record<UmamiSecretKey, string> = { umami_api_url: "UMAMI_API_URL", umami_api_key: "UMAMI_API_KEY", umami_website_id: "UMAMI_WEBSITE_ID" };
  // Chỉ hỏi CMS những biến mà môi trường chưa đặt; CMS lỗi hoặc chưa giải mã được thì coi như chưa có.
  async function readStored() {
    const stored: Partial<Record<UmamiSecretKey, string>> = {};
    for (const key of Object.keys(envNames) as UmamiSecretKey[]) {
      if (env[envNames[key]]?.trim() || !cmsSecret) continue;
      stored[key] = await cmsSecret(key).catch(() => undefined);
    }
    return stored;
  }

  async function request<T>(config: UmamiConfig, path: string, params: Record<string, string | number>, schema: z.ZodType<T>): Promise<T> {
    // Tên miền được tính (nếu đặt) áp cho mọi truy vấn: Umami lọc theo hostname ở stats, pageviews, metrics và sessions.
    const query = new URLSearchParams(Object.entries({ ...params, ...(config.hostname ? { hostname: config.hostname } : {}) }).map(([key, value]) => [key, String(value)]));
    const response = await fetcher(`${config.apiUrl}/api/websites/${config.websiteId}/${path}?${query}`, {
      headers: { authorization: `Bearer ${config.apiKey}`, accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(requestTimeoutMilliseconds),
    });
    if (!response.ok) throw new Error(`Umami trả HTTP ${response.status} cho ${path}.`);
    return schema.parse(await response.json());
  }

  // `periodDays`: số ngày gần nhất tính cả hôm nay (7, 30 hoặc 90); số liệu so sánh của Umami là khoảng liền trước cùng độ dài.
  // Không bao giờ ném lỗi: lỗi Umami được đổi thành `connection: "error"`.
  async function loadOverview(config: UmamiConfig, periodDays: DashboardRange): Promise<AnalyticsOverview> {
    // Số ngày đã chọn theo giờ Việt Nam, tính cả hôm nay: từ 0h ngày đầu đến hiện tại.
    const endAt = now().getTime();
    const todayStart = Date.parse(`${vietnamDate(endAt)}T00:00:00+07:00`);
    const startAt = todayStart - (periodDays - 1) * dayMilliseconds;
    const range = { startAt, endAt };

    try {
      const [stats, series, pages] = await Promise.all([
        request(config, "stats", range, umamiStatsSchema),
        request(config, "pageviews", { ...range, unit: "day", timezone }, umamiPageviewsSchema),
        request(config, "metrics", { ...range, type: "path", limit: topPagesLimit * 2 }, umamiMetricsSchema),
      ]);

      // Umami bỏ qua ngày không có dữ liệu: điền đủ số ngày để biểu đồ không bị thiếu cột.
      const byDate = (points: Array<{ x: string; y: number }>) => new Map(points.map((point) => [point.x.slice(0, 10), point.y]));
      const pageviews = byDate(series.pageviews);
      const visitors = byDate(series.sessions);
      const daily = Array.from({ length: periodDays }, (_, index) => {
        const date = vietnamDate(startAt + index * dayMilliseconds);
        return { date, pageviews: pageviews.get(date) ?? 0, visitors: visitors.get(date) ?? 0 };
      });

      return {
        connection: "connected",
        periodDays,
        totals: totalsFrom(stats),
        previous: totalsFrom(stats.comparison ?? {}),
        daily,
        topPages: pages.filter((page) => page.x && !isInternalPath(page.x)).slice(0, topPagesLimit).map((page) => ({ path: page.x, visitors: page.y })),
      };
    } catch (error) {
      logger.error("Không lấy được số liệu truy cập từ Umami.", { periodDays, error });
      return { connection: "error", periodDays, message: "Không lấy được số liệu từ công cụ thống kê. Kiểm tra dịch vụ Umami, API key và mã website." };
    }
  }

  // Tổng quan và Thống kê truy cập đều gọi hàm này ở MỖI lần mở trang và chờ Umami (ba truy vấn song song, tối đa 4 giây mỗi truy vấn): Umami chậm
  // hay ngừng thì trang nào cũng đứng 4 giây (đo: /admin và /admin/analytics ~4,0 giây mỗi lần, các trang khác 50–100 ms). Nên giữ kết quả theo
  // (kết nối, số ngày): thành công 60 giây, lỗi 30 giây (ngắn hơn để sửa xong cấu hình thì thấy sớm). Đổi khóa/địa chỉ Umami ở CMS đổi luôn khóa bộ đệm.
  // Hết hạn thì trả ngay bản cũ (tối đa 10 phút tuổi) và làm mới ở nền, nên không ai phải chờ lượt làm mới; chỉ lần đầu (hoặc sau hơn 10 phút
  // không ai mở) mới chờ Umami.
  const successCacheMilliseconds = 60_000;
  const errorCacheMilliseconds = 30_000;
  const staleCacheMilliseconds = 600_000;
  type CacheEntry = { storedAt: number; expiresAt: number; value: Promise<AnalyticsOverview>; refreshing: boolean };
  const cache = new Map<string, CacheEntry>();

  function remember(key: string, storedAt: number, value: Promise<AnalyticsOverview>) {
    const entry: CacheEntry = { storedAt, expiresAt: storedAt + successCacheMilliseconds, value, refreshing: false };
    if (cache.size >= 12 && !cache.has(key)) cache.clear();
    cache.set(key, entry);
    void value.then((overview) => { if (overview.connection === "error") entry.expiresAt = storedAt + errorCacheMilliseconds; });
    return entry;
  }

  async function getAnalyticsOverview(periodDays: DashboardRange = defaultPeriodDays): Promise<AnalyticsOverview> {
    const config = readConfig(env, await readStored());
    if (!config) return { connection: "not_connected", periodDays };

    const started = now().getTime();
    const key = [config.apiUrl, config.websiteId, config.apiKey, config.hostname, periodDays].join("\n");
    const hit = cache.get(key);
    if (hit && hit.expiresAt > started) return hit.value;
    if (hit && started - hit.storedAt < staleCacheMilliseconds) {
      // Bản cũ vẫn dùng được: trả ngay, làm mới ở nền (mỗi khóa một lượt làm mới tại một thời điểm).
      if (!hit.refreshing) {
        hit.refreshing = true;
        void loadOverview(config, periodDays).then((overview) => { remember(key, now().getTime(), Promise.resolve(overview)); });
      }
      return hit.value;
    }
    return remember(key, started, loadOverview(config, periodDays)).value;
  }

  // Chi tiết người truy cập (nguồn, quốc gia, thành phố, thiết bị, trình duyệt, hệ điều hành, người truy cập gần đây): chỉ trang Thống kê truy cập
  // dùng, nên tách khỏi tổng quan (Tổng quan mở rất nhiều lần, không cần thêm bảy truy vấn). Cùng cách giữ kết quả: 60 giây, lỗi 30 giây.
  const detailBreakdowns = [["referrers", "referrer"], ["countries", "country"], ["cities", "city"], ["devices", "device"], ["browsers", "browser"], ["systems", "os"]] as const;
  const recentVisitorsLimit = 10;
  const detailsCache = new Map<string, { expiresAt: number; value: Promise<AnalyticsDetails> }>();

  async function loadDetails(config: UmamiConfig, periodDays: DashboardRange): Promise<AnalyticsDetails> {
    const endAt = now().getTime();
    const startAt = Date.parse(`${vietnamDate(endAt)}T00:00:00+07:00`) - (periodDays - 1) * dayMilliseconds;
    const range = { startAt, endAt };
    // allSettled: một loại số liệu bị Umami từ chối (khác phiên bản) không làm mất cả trang; chỉ khi không loại nào lấy được mới báo lỗi kết nối.
    const [breakdowns, sessions, hourlySeries] = await Promise.all([
      Promise.allSettled(detailBreakdowns.map(([, type]) => request(config, "metrics", { ...range, type, limit: 10 }, umamiMetricsSchema))),
      Promise.allSettled([request(config, "sessions", { ...range, pageSize: recentVisitorsLimit }, umamiSessionsSchema)]),
      Promise.allSettled([request(config, "pageviews", { ...range, unit: "hour", timezone }, umamiPageviewsSchema)]),
    ]);
    const settled = [...breakdowns, ...sessions, ...hourlySeries];
    const failures = settled.filter((result): result is PromiseRejectedResult => result.status === "rejected");
    if (failures.length === settled.length) {
      logger.error("Không lấy được chi tiết người truy cập từ Umami.", { periodDays, error: failures[0].reason });
      return { connection: "error", periodDays, message: "Không lấy được số liệu từ công cụ thống kê. Kiểm tra dịch vụ Umami, API key và mã website." };
    }
    if (failures.length) logger.warn("Umami từ chối một số loại số liệu chi tiết người truy cập.", { periodDays, failures: failures.length, error: failures[0].reason });

    const unavailable: Extract<AnalyticsDetails, { connection: "connected" }>["unavailable"] = [];
    const listOf = (index: number, key: (typeof detailBreakdowns)[number][0]): AnalyticsBreakdownItem[] => {
      const result = breakdowns[index];
      if (result.status === "rejected") { unavailable.push(key); return []; }
      return result.value.filter((item) => key === "referrers" || item.x !== "").map((item) => ({ value: item.x, visitors: item.y }));
    };
    const [referrers, countries, cities, devices, browsers, systems] = detailBreakdowns.map(([key], index) => listOf(index, key));
    const visitorsResult = sessions[0];
    if (visitorsResult.status === "rejected") unavailable.push("recentVisitors");
    const recentVisitors = visitorsResult.status === "fulfilled" ? visitorsResult.value.data.map(({ id, country, region, city, browser, os, device, language, screen, firstAt, lastAt, visits, views }): AnalyticsVisitor => ({ id, country, region, city, browser, os, device, language, screen, firstSeen: firstAt, lastSeen: lastAt, visits, views })) : [];
    const hourlyResult = hourlySeries[0];
    if (hourlyResult.status === "rejected") unavailable.push("hourly");
    const { hourly, weekdays } = hourlyResult.status === "fulfilled" ? foldHourlySeries(hourlyResult.value.pageviews) : { hourly: Array<number>(24).fill(0), weekdays: Array<number>(7).fill(0) };
    return { connection: "connected", periodDays, referrers, countries, cities, devices, browsers, systems, recentVisitors, hourly, weekdays, unavailable };
  }

  async function getAnalyticsDetails(periodDays: DashboardRange = defaultPeriodDays): Promise<AnalyticsDetails> {
    const config = readConfig(env, await readStored());
    if (!config) return { connection: "not_connected", periodDays };
    const started = now().getTime();
    const key = [config.apiUrl, config.websiteId, config.apiKey, config.hostname, periodDays].join("\n");
    const hit = detailsCache.get(key);
    if (hit && hit.expiresAt > started) return hit.value;
    if (detailsCache.size >= 12 && !hit) detailsCache.clear();
    const value = loadDetails(config, periodDays);
    const entry = { expiresAt: started + successCacheMilliseconds, value };
    detailsCache.set(key, entry);
    void value.then((details) => { if (details.connection === "error") entry.expiresAt = started + errorCacheMilliseconds; });
    return value;
  }

  // ---- Báo cáo theo tab (trang Thống kê truy cập mới): khoảng tùy chọn, bộ lọc nguồn/thiết bị/quốc gia/đường dẫn, mỗi tab chỉ tải số liệu của mình. ----
  // Số liệu giữ theo từng (kết nối, truy vấn, tab, trang danh sách phiên) 60 giây, lỗi 30 giây; tối đa 40 mục.
  const reportCache = new Map<string, { expiresAt: number; value: Promise<AnalyticsReport> }>();
  const notConnectedOrError = (report: AnalyticsReport) => report.connection !== "connected";
  const errorMessage = "Không lấy được số liệu từ công cụ thống kê. Kiểm tra dịch vụ Umami, API key và mã website.";
  const optionsLimit = 30;

  type Metric = { x: string; y: number };
  const publicPaths = (items: Metric[], limit: number) => items.filter((item) => item.x && !isInternalPath(item.x)).slice(0, limit);
  const asItems = (items: Metric[], keepEmpty = false): AnalyticsBreakdownItem[] => items.filter((item) => keepEmpty || item.x !== "").map((item) => ({ value: item.x, visitors: item.y }));

  async function loadReport(config: UmamiConfig, query: AnalyticsQuery, section: AnalyticsSection, sessionsQuery: AnalyticsSessionsQuery): Promise<AnalyticsReport> {
    const range = queryTimestamps(query, now());
    const filters = umamiFilterParams(query.filters);
    const scoped = { ...range, ...filters };
    const metric = (type: string, limit: number, filtered = true) => request(config, "metrics", { ...(filtered ? scoped : range), type, limit }, umamiMetricsSchema);
    const unavailable: string[] = [];
    // Một loại số liệu bị Umami từ chối thì ghi vào "unavailable" và trả danh sách rỗng; nhờ vậy phân biệt được "chưa lấy được" với "không có dữ liệu".
    const optional = async <T,>(name: string, task: Promise<T>, fallback: T): Promise<T> => { try { return await task; } catch (error) { unavailable.push(name); logger.warn("Umami từ chối một loại số liệu thống kê.", { name, error }); return fallback; } };
    const noMetrics: Metric[] = [];

    try {
      // Tùy chọn cho ô lọc quốc gia và nguồn: luôn tính trên cả khoảng (không áp bộ lọc) để chọn được giá trị khác sau khi đã lọc.
      const optionsTask = Promise.all([metric("country", optionsLimit, false), metric("referrer", optionsLimit, false)]).then(([countries, referrers]) => ({ countries: asItems(countries), referrers: asItems(referrers) })).catch(() => ({ countries: [], referrers: [] }));

      let data: AnalyticsReportData;
      if (section === "overview") {
        // Hai truy vấn lõi (tổng và chuỗi theo ngày) hỏng thì cả tab lỗi; các nhóm phụ hỏng thì chỉ ô đó báo chưa lấy được.
        const [stats, series] = await Promise.all([request(config, "stats", scoped, umamiStatsSchema), request(config, "pageviews", { ...scoped, unit: "day", timezone }, umamiPageviewsSchema)]);
        const [pages, sources, devices, systems, browsers] = await Promise.all([
          optional("pages", metric("path", 20), noMetrics), optional("sources", metric("referrer", 6), noMetrics), optional("devices", metric("device", 10), noMetrics),
          optional("systems", metric("os", 10), noMetrics), optional("browsers", metric("browser", 10), noMetrics),
        ]);
        data = {
          section, totals: totalsFrom(stats), previous: totalsFrom(stats.comparison ?? {}),
          trend: bucketTrend(fillDaily(query.from, query.days, series.pageviews, series.sessions), query.unit),
          topPages: asItems(publicPaths(pages, 5)), topSources: asItems(sources, true).slice(0, 5), devices: asItems(devices), systems: asItems(systems), browsers: asItems(browsers),
        };
      } else if (section === "sources") {
        const names = ["channels", "referrers", "utmSources", "utmMediums", "utmCampaigns", "countries", "cities"] as const;
        const results = await Promise.allSettled([metric("channel", 10), metric("referrer", 25), metric("utmSource", 15), metric("utmMedium", 15), metric("utmCampaign", 15), metric("country", 25), metric("city", 25)]);
        if (results.every((result) => result.status === "rejected")) throw (results[0] as PromiseRejectedResult).reason;
        const lists = results.map((result, index) => { if (result.status === "rejected") { unavailable.push(names[index]); return [] as AnalyticsBreakdownItem[]; } return asItems(result.value, names[index] === "referrers"); });
        data = { section, channels: lists[0], referrers: lists[1], utmSources: lists[2], utmMediums: lists[3], utmCampaigns: lists[4], countries: lists[5], cities: lists[6] };
      } else if (section === "content") {
        const [pages, entries, exits] = await Promise.all([metric("path", 60), optional("entries", metric("entry", 25), noMetrics), optional("exits", metric("exit", 25), noMetrics)]);
        data = { section, pages: asItems(publicPaths(pages, 50)), entries: asItems(publicPaths(entries, 20)), exits: asItems(publicPaths(exits, 20)) };
      } else {
        const sessionsTask = request(config, "sessions", { ...scoped, page: sessionsQuery.page, pageSize: sessionsQuery.pageSize, ...(cleanSearch(sessionsQuery.search) ? { search: cleanSearch(sessionsQuery.search) } : {}) }, umamiSessionsPageSchema);
        const { windows, days: heatmapDays } = hourlyWindows(query.from, query.to, now().getTime());
        const hourlyTask = Promise.allSettled(windows.map((window) => request(config, "pageviews", { ...window, ...filters, unit: "hour", timezone }, umamiPageviewsSchema)));
        const [sessions, hourly] = await Promise.all([sessionsTask, hourlyTask]);
        const points = hourly.flatMap((result) => result.status === "fulfilled" ? result.value.pageviews : []);
        if (hourly.length && hourly.every((result) => result.status === "rejected")) unavailable.push("heatmap");
        data = {
          section,
          sessions: { rows: sessions.data.map(({ id, country, region, city, browser, os, device, language, screen, firstAt, lastAt, visits, views }): AnalyticsVisitor => ({ id, country, region, city, browser, os, device, language, screen, firstSeen: firstAt, lastSeen: lastAt, visits, views })), total: sessions.count, page: sessions.page || sessionsQuery.page, pageSize: sessions.pageSize || sessionsQuery.pageSize },
          heatmap: heatmapFromHourly(points), heatmapDays,
        };
      }
      return { connection: "connected", query, asOf: now().toISOString(), filterOptions: await optionsTask, unavailable, data };
    } catch (error) {
      logger.error("Không lấy được báo cáo thống kê truy cập từ Umami.", { section, from: query.from, to: query.to, error });
      return { connection: "error", message: errorMessage };
    }
  }

  async function getAnalyticsReport(query: AnalyticsQuery, section: AnalyticsSection, sessionsQuery: AnalyticsSessionsQuery = { page: 1, pageSize: 25, search: "" }): Promise<AnalyticsReport> {
    const config = readConfig(env, await readStored());
    if (!config) return { connection: "not_connected" };
    const started = now().getTime();
    const key = [config.apiUrl, config.websiteId, config.apiKey, config.hostname, section, JSON.stringify(query), section === "visitors" ? JSON.stringify(sessionsQuery) : ""].join("\n");
    const hit = reportCache.get(key);
    if (hit && hit.expiresAt > started) return hit.value;
    if (reportCache.size >= 40 && !hit) reportCache.clear();
    const value = loadReport(config, query, section, sessionsQuery);
    const entry = { expiresAt: started + successCacheMilliseconds, value };
    reportCache.set(key, entry);
    void value.then((report) => { if (notConnectedOrError(report)) entry.expiresAt = started + errorCacheMilliseconds; });
    return value;
  }

  /** Hành trình của một phiên (người truy cập): thông tin thiết bị/vị trí và các trang đã xem theo thời gian. null khi không tìm thấy hoặc Umami lỗi. */
  async function getAnalyticsSession(id: string): Promise<AnalyticsSessionDetail | null> {
    if (!z.string().uuid().safeParse(id).success) return null;
    const config = readConfig(env, await readStored());
    if (!config) return null;
    const endAt = now().getTime();
    const startAt = endAt - 366 * dayMilliseconds;
    try {
      const [session, activity] = await Promise.all([
        request(config, `sessions/${id}`, {}, umamiSessionItemSchema).catch(() => null),
        request(config, `sessions/${id}/activity`, { startAt, endAt }, umamiSessionActivitySchema),
      ]);
      const steps = activity.map((item) => ({ time: item.createdAt, path: item.urlPath ?? "", query: item.urlQuery?.trim() || null, referrer: item.referrerDomain?.trim() || null, event: item.eventType === 2 ? item.eventName?.trim() || "Sự kiện" : null }))
        .sort((a, b) => Date.parse(a.time) - Date.parse(b.time)).slice(0, 500);
      const visitor: AnalyticsVisitor | null = session ? { id: session.id, country: session.country, region: session.region, city: session.city, browser: session.browser, os: session.os, device: session.device, language: session.language, screen: session.screen, firstSeen: session.firstAt, lastSeen: session.lastAt, visits: session.visits, views: session.views } : null;
      return { id, visitor, steps };
    } catch (error) {
      logger.error("Không lấy được hành trình phiên truy cập từ Umami.", { error });
      return null;
    }
  }

  return { getAnalyticsOverview, getAnalyticsDetails, getAnalyticsReport, getAnalyticsSession };
}

const analyticsService = createAnalyticsService({ fetch: (...args) => fetch(...args), env: process.env, now: () => new Date(), cmsSecret: getCmsSecret });

/** Số liệu truy cập 7 ngày gần nhất từ Umami tự host; chưa cấu hình thì trả `not_connected`. */
export const getAnalyticsOverview = analyticsService.getAnalyticsOverview;
/** Chi tiết người truy cập 7/30/90 ngày (nguồn, vị trí, thiết bị, người truy cập gần đây) từ Umami; không có địa chỉ IP vì Umami không lưu. */
export const getAnalyticsDetails = analyticsService.getAnalyticsDetails;
/** Báo cáo theo tab cho trang Thống kê truy cập (khoảng tùy chọn + bộ lọc); chưa kết nối thì `not_connected`. */
export const getAnalyticsReport = analyticsService.getAnalyticsReport;
/** Hành trình một phiên truy cập (trang đã xem theo thời gian) từ Umami. */
export const getAnalyticsSession = analyticsService.getAnalyticsSession;
