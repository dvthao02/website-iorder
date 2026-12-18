import { readFile as readFileFromDisk } from "node:fs/promises";

import { logger } from "../shared/logger";
import { createTokenProvider, GoogleAuthError, parseServiceAccountKey, type ServiceAccountKey } from "./google-auth";
import {
  searchAnalyticsResponseSchema, searchConsoleIndexCheckGapMinutes, searchConsoleIndexHistoryLimit, searchConsoleIndexStatuses, siteListResponseSchema, sitemapListResponseSchema,
  type SearchConsoleDay, type SearchConsoleDiagnosis, type SearchConsoleIndexItem, type SearchConsoleIndexReport, type SearchConsoleOpportunity, type SearchConsoleOverview, type SearchConsolePageQueries,
  type SearchConsolePageRow, type SearchConsoleQuery, type SearchConsoleReport, type SearchConsoleSitemap, type SearchConsoleTotals,
} from "./search-console.contract";
import { mapWithLimit, pathOf, toIndexItem, urlInspectionEndpoint, urlInspectionResponseSchema } from "./search-console.index";

// Chỉ đọc số liệu tìm kiếm của chính website (Search Analytics) bằng tài khoản dịch vụ được chủ website thêm vào Search Console.
// Không có thao tác nào ghi ngược lên Google. Kết quả được nhớ trong bộ nhớ vài giờ vì Google chỉ cập nhật theo ngày.

const apiBase = "https://www.googleapis.com/webmasters/v3";
const dayMilliseconds = 86_400_000;
const vietnamOffsetMilliseconds = 7 * 3_600_000;
const requestTimeoutMilliseconds = 8_000;
const cacheTtlMilliseconds = 6 * 3_600_000;
const errorTtlMilliseconds = 60_000;
/** Báo cáo ở màn Google Search Console: sơ đồ trang đổi trong ngày nên nhớ ngắn hơn số liệu tìm kiếm. */
const reportTtlMilliseconds = 30 * 60_000;
/** "Đồng bộ lại" bỏ qua bộ nhớ tạm, trừ khi vừa lấy trong chừng này (bấm liên tục không gọi Google liên tục). */
const reportRefreshGapMilliseconds = 60_000;
/** Hỏi tình trạng từng trang: tối đa chừng này trang mỗi lần, chừng này yêu cầu cùng lúc (Google cho 600 lượt/phút, 2.000 lượt/ngày). */
const maxInspections = 200;
const inspectionConcurrency = 6;
const inspectionTimeoutMilliseconds = 20_000;
/** Google trả dữ liệu trễ khoảng 2–3 ngày; khoảng xem (mặc định 28 ngày) kết thúc cách hôm nay 3 ngày. */
const dataLagDays = 3;
const periodDays = 28;

// Ngưỡng "cơ hội" theo kinh nghiệm chung, không phải quy tắc của Google.
const minImpressionsNearPageOne = 10;
const minImpressionsLowCtr = 50;
const lowCtr = 0.02;
const maxOpportunities = 10;

export type SearchConsoleDependencies = {
  fetch: typeof fetch;
  env: Record<string, string | undefined>;
  now: () => Date;
  readFile: (path: string) => Promise<string>;
  /** Địa chỉ website đã khai trong Cài đặt "Tên miền & SEO" (để chọn đúng thuộc tính và dựng địa chỉ trang). */
  siteUrl: () => Promise<string | null | undefined>;
  /**
   * Khóa/thuộc tính Super Admin nhập ở CMS (khung khóa cuối màn Search Console), chỉ dùng khi biến môi trường chưa đặt (biến luôn thắng).
   * Không truyền thì chỉ đọc biến môi trường như trước.
   */
  cmsSecret?: (key: "google_service_account" | "search_console_property") => Promise<string | undefined>;
  /**
   * Kết nối bằng "Đăng nhập Google" ở màn Google Search Console (search-console.connect.ts). Có thì dùng trước khóa nhập ở CMS;
   * biến môi trường của tài khoản dịch vụ vẫn thắng.
   */
  oauthSession?: () => Promise<{ email: string; token: () => Promise<string> } | undefined>;
  /** Nơi lưu kết quả hỏi Google tình trạng từng trang (site_settings), để mở màn không phải hỏi lại. */
  indexReportStore?: { read(): Promise<SearchConsoleIndexReport | null>; save(report: SearchConsoleIndexReport): Promise<void> };
  /** Các địa chỉ trang trong sơ đồ trang của website. */
  sitemapUrls?: (siteUrl: string) => Promise<string[]>;
};

export const defaultReadFile = (path: string) => readFileFromDisk(path, "utf8");

function vietnamDate(instant: number) {
  return new Date(instant + vietnamOffsetMilliseconds).toISOString().slice(0, 10);
}

/** `days` ngày gần nhất có dữ liệu ổn định (kết thúc cách hôm nay 3 ngày). */
export function searchConsolePeriod(now: Date, days = periodDays) {
  const end = now.getTime() - dataLagDays * dayMilliseconds;
  return { startDate: vietnamDate(end - (days - 1) * dayMilliseconds), endDate: vietnamDate(end) };
}

/** Số trang của sơ đồ trang: Google đếm riêng trang (web) và ảnh, video; chỉ lấy trang. */
export function sitemapPageCount(contents: ReadonlyArray<{ type?: string; submitted?: number }>) {
  const web = contents.filter((content) => content.type === "web");
  return (web.length ? web : contents.filter((content) => !content.type)).reduce((sum, content) => sum + (content.submitted ?? 0), 0);
}

/** Khoảng cùng độ dài liền trước (để so sánh). */
export function previousPeriod(period: { startDate: string; endDate: string }) {
  const days = Math.round((Date.parse(`${period.endDate}T00:00:00Z`) - Date.parse(`${period.startDate}T00:00:00Z`)) / dayMilliseconds) + 1;
  const shift = (date: string) => vietnamDate(Date.parse(`${date}T00:00:00Z`) - vietnamOffsetMilliseconds - days * dayMilliseconds);
  return { startDate: shift(period.startDate), endDate: shift(period.endDate) };
}

/** Mọi ngày trong khoảng, ngày Google không có dòng nào là 0. */
export function fillDays(period: { startDate: string; endDate: string }, rows: ReadonlyArray<{ keys: string[]; clicks: number; impressions: number; ctr?: number; position?: number }>) {
  const byDate = new Map(rows.map((row) => [row.keys[0], row]));
  const days: SearchConsoleDay[] = [];
  for (let time = Date.parse(`${period.startDate}T00:00:00Z`); time <= Date.parse(`${period.endDate}T00:00:00Z`); time += dayMilliseconds) {
    const date = new Date(time).toISOString().slice(0, 10);
    const row = byDate.get(date);
    days.push({ date, clicks: row?.clicks ?? 0, impressions: row?.impressions ?? 0, ctr: row?.ctr ?? 0, position: row?.impressions ? row.position ?? 0 : 0 });
  }
  return days;
}

const totalsOf = (response: { rows?: Array<{ clicks: number; impressions: number; ctr: number; position: number }> }): SearchConsoleTotals => {
  const row = response.rows?.[0];
  return { clicks: row?.clicks ?? 0, impressions: row?.impressions ?? 0, ctr: row?.ctr ?? 0, position: row?.position ?? 0 };
};

/** Cụm có nhiều lượt hiện mà hạng 8–20 (gần trang đầu) hoặc đã ở trang đầu nhưng ít người bấm: sửa tiêu đề/mô tả/nội dung thường có lời nhất. */
export function buildOpportunities(queries: readonly SearchConsoleQuery[]): SearchConsoleOpportunity[] {
  const nearPageOne = queries.filter((item) => item.position >= 8 && item.position <= 20 && item.impressions >= minImpressionsNearPageOne)
    .map((item): SearchConsoleOpportunity => ({ ...item, reason: "near_page_one" }));
  const lowClicks = queries.filter((item) => item.position < 8 && item.impressions >= minImpressionsLowCtr && item.ctr < lowCtr)
    .map((item): SearchConsoleOpportunity => ({ ...item, reason: "low_ctr" }));
  return [...nearPageOne, ...lowClicks].sort((a, b) => b.impressions - a.impressions).slice(0, maxOpportunities);
}

/** Chọn thuộc tính Search Console khớp tên miền website: ưu tiên "Tên miền" (sc-domain), rồi https://tên-miền/, rồi www, rồi http. */
export function pickProperty(entries: ReadonlyArray<{ siteUrl: string; permissionLevel?: string }>, siteUrl: string | null | undefined) {
  if (!siteUrl) return undefined;
  let host: string;
  try { host = new URL(siteUrl).hostname.toLowerCase(); } catch { return undefined; }
  const apex = host.replace(/^www\./, "");
  const candidates = [`sc-domain:${apex}`, `https://${host}/`, `https://${apex}/`, `https://www.${apex}/`, `http://${host}/`, `http://${apex}/`];
  const usable = new Set(entries.filter((entry) => entry.permissionLevel !== "siteUnverifiedUser").map((entry) => entry.siteUrl.toLowerCase()));
  return candidates.find((candidate) => usable.has(candidate.toLowerCase()));
}

function toQueries(response: { rows?: Array<{ keys: string[]; clicks: number; impressions: number; ctr: number; position: number }> }): SearchConsoleQuery[] {
  return (response.rows ?? []).filter((row) => row.keys[0]).map((row) => ({ query: row.keys[0], clicks: row.clicks, impressions: row.impressions, ctr: row.ctr, position: row.position }));
}

class GoogleApiError extends Error {
  constructor(readonly status: number) {
    super(`Google trả HTTP ${status}.`);
    this.name = "GoogleApiError";
  }
}

/** Câu giải thích dễ hiểu cho người vận hành; không chứa khóa hay mã truy cập. */
export function explainError(error: unknown, serviceAccountEmail?: string) {
  const email = serviceAccountEmail ? ` “${serviceAccountEmail}”` : "";
  if (error instanceof GoogleApiError) {
    if (error.status === 401 || error.status === 403) return `Google chưa cho phép tài khoản${email} đọc dữ liệu. Thêm email đó vào Search Console (Cài đặt → Người dùng và quyền → Thêm người dùng) rồi thử lại; nếu đã thêm ở quyền Hạn chế mà vẫn lỗi, nâng lên quyền Đầy đủ.`;
    if (error.status === 404) return "Google không tìm thấy thuộc tính Search Console này. Kiểm tra tên miền đã được thêm và xác minh.";
    if (error.status === 429) return "Google đang giới hạn số lần gọi tạm thời. Thử lại sau ít phút.";
    return `Google báo lỗi (HTTP ${error.status}). Thử lại sau.`;
  }
  if (error instanceof GoogleAuthError) return error.message;
  if (error instanceof Error && error.name === "SearchConsoleSetupError") return error.message;
  return "Không lấy được dữ liệu từ Google Search Console. Thử lại sau.";
}

/** Không hỏi được Google tình trạng các trang; `message` viết cho người vận hành. */
export class SearchConsoleCheckError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SearchConsoleCheckError";
  }
}

class SearchConsoleSetupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SearchConsoleSetupError";
  }
}

type Entry<T> = { value: T; at: number };

type SessionInfo = { email: string; token: () => Promise<string>; source: "file" | "json" | "cms" | "oauth" };

export function createSearchConsoleService({ fetch: fetcher, env, now, readFile, siteUrl, cmsSecret, oauthSession, indexReportStore, sitemapUrls }: SearchConsoleDependencies) {
  let session: Promise<SessionInfo | undefined> | undefined;
  const cache = new Map<string, Entry<unknown>>();
  // Chữ ký của phần cấu hình đang lấy từ CMS: đổi khóa/thuộc tính ở CMS thì xóa số liệu đã nhớ để lần sau dùng khóa mới ngay.
  let cmsSignature: string | undefined;
  let cmsSession: { raw: string; info: SessionInfo } | undefined;

  const envKeyConfigured = () => Boolean(env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim() || env.GOOGLE_SERVICE_ACCOUNT_FILE?.trim());
  const propertyOverride = async () => env.SEARCH_CONSOLE_PROPERTY?.trim() || (await cmsSecret?.("search_console_property")) || undefined;

  async function syncCmsSource() {
    if (!cmsSecret) return;
    const oauth = await oauthSession?.().catch(() => undefined);
    const signature = envKeyConfigured() ? "env" : `${oauth ? `oauth:${oauth.email}` : (await cmsSecret("google_service_account")) ?? ""}|${(await cmsSecret("search_console_property")) ?? ""}`;
    if (cmsSignature !== undefined && cmsSignature !== signature) cache.clear();
    cmsSignature = signature;
  }

  function buildSession(raw: string, source: SessionInfo["source"]): SessionInfo {
    let key: ServiceAccountKey;
    try { key = parseServiceAccountKey(raw); } catch (error) { throw new SearchConsoleSetupError(error instanceof Error ? error.message : "Khóa tài khoản dịch vụ không hợp lệ."); }
    return { email: key.clientEmail, token: createTokenProvider({ fetch: fetcher, now, key }), source };
  }

  async function loadCmsSession(): Promise<SessionInfo | undefined> {
    const raw = await cmsSecret?.("google_service_account");
    if (!raw) { cmsSession = undefined; return undefined; }
    if (cmsSession?.raw !== raw) cmsSession = { raw, info: buildSession(raw, "cms") };
    return cmsSession.info;
  }

  async function loadOAuthOrCmsSession(): Promise<SessionInfo | undefined> {
    const oauth = await oauthSession?.();
    if (oauth) return { email: oauth.email, token: oauth.token, source: "oauth" };
    return loadCmsSession();
  }

  function loadSession() {
    // Biến môi trường luôn thắng; chưa đặt thì dùng kết nối "Đăng nhập Google", rồi tới khóa nhập ở CMS (xét lại mỗi lần vì Super Admin có thể vừa đổi).
    if (!envKeyConfigured()) return loadOAuthOrCmsSession();
    session ??= (async () => {
      const inline = env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim();
      const file = env.GOOGLE_SERVICE_ACCOUNT_FILE?.trim();
      let raw = inline;
      if (!raw) {
        try { raw = await readFile(file!); } catch { throw new SearchConsoleSetupError("Không đọc được tệp khóa tại GOOGLE_SERVICE_ACCOUNT_FILE. Kiểm tra đường dẫn và quyền đọc tệp."); }
      }
      return buildSession(raw, inline ? "json" : "file");
    })();
    // Cấu hình hỏng thì lần sau đọc lại (người vận hành có thể vừa sửa tệp).
    session.catch(() => { session = undefined; });
    return session;
  }

  async function call<T>(token: string, path: string, init?: { body?: unknown; timeout?: number; method?: "DELETE" }): Promise<T> {
    let response: Response;
    try {
      response = await fetcher(path.startsWith("https://") ? path : `${apiBase}${path}`, {
        method: init?.method ?? (init?.body !== undefined ? "POST" : "GET"),
        headers: { authorization: `Bearer ${token}`, accept: "application/json", ...(init?.body !== undefined ? { "content-type": "application/json" } : {}) },
        ...(init?.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
        cache: "no-store",
        signal: AbortSignal.timeout(init?.timeout ?? requestTimeoutMilliseconds),
      });
    } catch {
      throw new Error("Không kết nối được Google Search Console.");
    }
    if (!response.ok) throw new GoogleApiError(response.status);
    const text = await response.text();
    return (text ? JSON.parse(text) : {}) as T;
  }

  async function resolveProperty(token: string, email: string) {
    const override = await propertyOverride();
    if (override) return override;
    const site = await siteUrl();
    const entries = siteListResponseSchema.parse(await call(token, "/sites")).siteEntry ?? [];
    const property = pickProperty(entries, site);
    if (property) return property;
    const host = site ? new URL(site).hostname : "";
    throw new SearchConsoleSetupError(entries.length
      ? `Tài khoản “${email}” thấy ${entries.length} website trong Search Console nhưng không có website nào khớp “${host || "địa chỉ website"}”. Kiểm tra địa chỉ website trong Cài đặt “Tên miền & SEO”, hoặc đặt SEARCH_CONSOLE_PROPERTY.`
      : `Tài khoản “${email}” chưa thấy website nào trong Search Console. Thêm email đó vào website ở Search Console (Cài đặt → Người dùng và quyền → Thêm người dùng).`);
  }

  const searchAnalytics = async (token: string, property: string, body: Record<string, unknown>) =>
    searchAnalyticsResponseSchema.parse(await call(token, `/sites/${encodeURIComponent(property)}/searchAnalytics/query`, { body }));

  function fresh<T>(key: string, ttl: number) {
    const entry = cache.get(key) as Entry<T> | undefined;
    return entry && now().getTime() - entry.at < ttl ? entry.value : undefined;
  }
  const remember = (key: string, value: unknown) => cache.set(key, { value, at: now().getTime() });

  /** Có kết quả thành công cũ (hết hạn) thì dùng tạm khi Google lỗi, thay vì báo lỗi ngay. */
  function staleFallback<T>(key: string) {
    return (cache.get(key) as Entry<T> | undefined)?.value;
  }

  async function failure(error: unknown, context: string, key: string) {
    const email = await loadSession().then((current) => current?.email, () => undefined);
    const message = explainError(error, email);
    logger.warn(`Search Console: ${context}`, { message });
    remember(`${key}:error`, { connection: "error", message });
    return { connection: "error" as const, message };
  }

  async function getOverview(): Promise<SearchConsoleOverview> {
    await syncCmsSource();
    const cached = fresh<SearchConsoleOverview>("overview", cacheTtlMilliseconds) ?? fresh<SearchConsoleOverview>("overview:error", errorTtlMilliseconds);
    if (cached) return cached;
    try {
      const current = await loadSession();
      if (!current) return { connection: "not_configured" };
      const token = await current.token();
      const property = await resolveProperty(token, current.email);
      const period = searchConsolePeriod(now());
      const [totalsResponse, queriesResponse] = await Promise.all([
        searchAnalytics(token, property, period),
        searchAnalytics(token, property, { ...period, dimensions: ["query"], rowLimit: 250 }),
      ]);
      const total = totalsResponse.rows?.[0];
      const totals: SearchConsoleTotals = { clicks: total?.clicks ?? 0, impressions: total?.impressions ?? 0, ctr: total?.ctr ?? 0, position: total?.position ?? 0 };
      const queries = toQueries(queriesResponse);
      const result: SearchConsoleOverview = {
        connection: "connected", property, period, totals,
        topQueries: [...queries].sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions).slice(0, 10),
        opportunities: buildOpportunities(queries),
      };
      remember("overview", result);
      return result;
    } catch (error) {
      const stale = staleFallback<SearchConsoleOverview>("overview");
      if (stale) { logger.warn("Search Console: lỗi khi làm mới, dùng số liệu cũ.", { message: explainError(error) }); return stale; }
      return failure(error, "không lấy được tổng quan.", "overview");
    }
  }

  /** Những cụm khách gõ để thấy một trang cụ thể (tối đa 10, nhiều lượt hiện nhất). `path` là đường dẫn công khai, ví dụ /news/ten-bai. */
  async function getPageQueries(path: string): Promise<SearchConsolePageQueries> {
    await syncCmsSource();
    const key = `page:${path}`;
    const cached = fresh<SearchConsolePageQueries>(key, cacheTtlMilliseconds) ?? fresh<SearchConsolePageQueries>(`${key}:error`, errorTtlMilliseconds);
    if (cached) return cached;
    try {
      const current = await loadSession();
      if (!current) return { connection: "not_configured" };
      const site = await siteUrl();
      if (!site) throw new SearchConsoleSetupError("Chưa đặt địa chỉ website trong Cài đặt “Tên miền & SEO” nên chưa hỏi Google về từng trang được.");
      const token = await current.token();
      const property = await resolveProperty(token, current.email);
      const period = searchConsolePeriod(now());
      const response = await searchAnalytics(token, property, {
        ...period, dimensions: ["query"], rowLimit: 10,
        dimensionFilterGroups: [{ groupType: "and", filters: [{ dimension: "page", operator: "equals", expression: `${new URL(site).origin}${path}` }] }],
      });
      const result: SearchConsolePageQueries = { connection: "connected", period, queries: toQueries(response).sort((a, b) => b.impressions - a.impressions) };
      remember(key, result);
      return result;
    } catch (error) {
      const stale = staleFallback<SearchConsolePageQueries>(key);
      if (stale) return stale;
      return failure(error, `không lấy được cụm tìm kiếm của ${path}.`, key);
    }
  }

  async function listSitemaps(token: string, property: string): Promise<SearchConsoleSitemap[]> {
    const response = sitemapListResponseSchema.parse(await call(token, `/sites/${encodeURIComponent(property)}/sitemaps`));
    return (response.sitemap ?? []).map((item) => ({
      path: item.path, lastSubmitted: item.lastSubmitted ?? null, lastDownloaded: item.lastDownloaded ?? null, isPending: Boolean(item.isPending),
      errors: item.errors ?? 0, warnings: item.warnings ?? 0, submitted: sitemapPageCount(item.contents ?? []),
      current: Boolean(currentSitemap && item.path === currentSitemap),
    }));
  }

  let currentSitemap: string | undefined;

  /**
   * Gỡ một sơ đồ trang cũ khỏi Search Console (ví dụ sitemap của website trước khi làm lại). Chỉ gỡ được sơ đồ đang có trong danh sách
   * và không phải sơ đồ hiện tại của website. Chỉ bỏ đăng ký trên Google, không đụng tới website.
   */
  async function removeSitemap(path: string) {
    const current = await loadSession().catch((error: unknown) => { throw new SearchConsoleCheckError(explainError(error)); });
    if (!current) throw new SearchConsoleCheckError("Chưa nối Google Search Console.");
    try {
      const token = await current.token();
      const property = await resolveProperty(token, current.email);
      const site = await siteUrl().catch(() => null);
      currentSitemap = site ? new URL("/sitemap.xml", site).toString() : undefined;
      const listed = await listSitemaps(token, property);
      const target = listed.find((item) => item.path === path);
      if (!target) throw new SearchConsoleCheckError("Không thấy sơ đồ trang này trong Search Console.");
      if (target.current) throw new SearchConsoleCheckError("Đây là sơ đồ trang đang dùng của website, không gỡ.");
      await call(token, `/sites/${encodeURIComponent(property)}/sitemaps/${encodeURIComponent(path)}`, { method: "DELETE" });
      for (const key of [...cache.keys()]) if (key.startsWith("report")) cache.delete(key);
    } catch (error) {
      if (error instanceof SearchConsoleCheckError) throw error;
      throw new SearchConsoleCheckError(explainError(error, current.email));
    }
  }

  /** Báo cáo đầy đủ cho màn Google Search Console: số liệu `days` ngày (so với khoảng cùng độ dài liền trước), theo ngày, cụm và trang hàng đầu, sơ đồ trang. */
  async function getReport(days: number = periodDays, options: { refresh?: boolean } = {}): Promise<SearchConsoleReport> {
    await syncCmsSource();
    const cacheKey = days === periodDays ? "report" : `report:${days}`;
    const cached = fresh<SearchConsoleReport>(cacheKey, options.refresh ? reportRefreshGapMilliseconds : reportTtlMilliseconds) ?? fresh<SearchConsoleReport>(`${cacheKey}:error`, errorTtlMilliseconds);
    if (cached) return cached;
    try {
      const current = await loadSession();
      if (!current) return { connection: "not_configured" };
      const token = await current.token();
      const property = await resolveProperty(token, current.email);
      const site = await siteUrl().catch(() => null);
      const origin = site ? new URL(site).origin : "";
      currentSitemap = site ? new URL("/sitemap.xml", site).toString() : undefined;
      const period = searchConsolePeriod(now(), days);
      const [totals, previous, daily, queries, pages, sitemaps] = await Promise.all([
        searchAnalytics(token, property, period),
        searchAnalytics(token, property, previousPeriod(period)),
        searchAnalytics(token, property, { ...period, dimensions: ["date"], rowLimit: days + 10 }),
        searchAnalytics(token, property, { ...period, dimensions: ["query"], rowLimit: 250 }),
        searchAnalytics(token, property, { ...period, dimensions: ["page"], rowLimit: 10 }),
        listSitemaps(token, property).then((items) => ({ items }), (error: unknown) => ({ problem: explainError(error, current.email) })),
      ]);
      const queryRows = toQueries(queries);
      const topPages: SearchConsolePageRow[] = (pages.rows ?? []).filter((row) => row.keys[0]).map((row) => ({ path: pathOf(row.keys[0], origin), clicks: row.clicks, impressions: row.impressions, ctr: row.ctr, position: row.position }));
      const result: SearchConsoleReport = {
        connection: "connected", property, days, period, totals: totalsOf(totals), previous: totalsOf(previous), daily: fillDays(period, daily.rows ?? []),
        topQueries: [...queryRows].sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions).slice(0, 10),
        topPages, opportunities: buildOpportunities(queryRows),
        sitemaps: "items" in sitemaps ? sitemaps.items : [], ...("problem" in sitemaps ? { sitemapProblem: sitemaps.problem } : {}),
        fetchedAt: now().toISOString(),
      };
      remember(cacheKey, result);
      return result;
    } catch (error) {
      const stale = staleFallback<SearchConsoleReport>(cacheKey);
      if (stale) return stale;
      return failure(error, "không lấy được báo cáo.", cacheKey);
    }
  }

  const readIndexReport = async () => (await indexReportStore?.read().catch(() => null)) ?? null;

  /**
   * Hỏi Google tình trạng từng trang trong sơ đồ trang (đã có trên Google chưa, vì sao chưa) rồi lưu lại. Hai lần cách nhau ít nhất
   * searchConsoleIndexCheckGapMinutes phút: bấm sớm hơn thì trả kết quả đã lưu. Lỗi chung (chưa nối, Google từ chối) ném SearchConsoleCheckError.
   */
  async function checkIndex(): Promise<SearchConsoleIndexReport> {
    const previousReport = await readIndexReport();
    if (previousReport && now().getTime() - Date.parse(previousReport.checkedAt) < searchConsoleIndexCheckGapMinutes * 60_000) return previousReport;
    const current = await loadSession().catch((error: unknown) => { throw new SearchConsoleCheckError(explainError(error)); });
    if (!current) throw new SearchConsoleCheckError("Chưa nối Google Search Console.");
    const site = await siteUrl().catch(() => null);
    if (!site || !sitemapUrls) throw new SearchConsoleCheckError("Chưa đặt địa chỉ website trong Cài đặt “Tên miền & SEO”.");
    let token: string;
    let property: string;
    try {
      token = await current.token();
      property = await resolveProperty(token, current.email);
    } catch (error) {
      throw new SearchConsoleCheckError(explainError(error, current.email));
    }
    const urls = await sitemapUrls(site).catch(() => { throw new SearchConsoleCheckError("Không đọc được sơ đồ trang (sitemap.xml) của website."); });
    if (!urls.length) throw new SearchConsoleCheckError("Sơ đồ trang của website chưa có trang nào.");
    const origin = new URL(site).origin;
    let firstError: unknown;
    const results = await mapWithLimit(urls.slice(0, maxInspections), inspectionConcurrency, async (url): Promise<SearchConsoleIndexItem | null> => {
      try {
        const response = urlInspectionResponseSchema.parse(await call(token, urlInspectionEndpoint, { body: { inspectionUrl: url, siteUrl: property, languageCode: "en-US" }, timeout: inspectionTimeoutMilliseconds }));
        return toIndexItem(url, origin, response);
      } catch (error) {
        firstError ??= error;
        return null;
      }
    });
    const items = results.filter((item): item is SearchConsoleIndexItem => item !== null);
    if (!items.length) throw new SearchConsoleCheckError(explainError(firstError, current.email));
    const checkedAt = now().toISOString();
    const counts = Object.fromEntries(searchConsoleIndexStatuses.map((status) => [status, items.filter((item) => item.status === status).length]));
    // Diễn biến qua các lần hỏi; đổi thuộc tính (website khác) thì bắt đầu lại.
    const history = [...(previousReport?.property === property ? previousReport.history : []), { checkedAt, counts }].slice(-searchConsoleIndexHistoryLimit);
    const answered = new Set(items.map((item) => item.url));
    const report: SearchConsoleIndexReport = { checkedAt, property, total: urls.length, items, failed: results.length - items.length, history, unchecked: urls.filter((url) => !answered.has(url)) };
    if (firstError) logger.warn("Search Console: một số trang không hỏi được tình trạng.", { failed: report.failed, message: explainError(firstError) });
    await indexReportStore?.save(report);
    return report;
  }

  /**
   * Hỏi Google riêng vài trang (chọn ở bảng URL, tối đa searchConsoleInspectBatchLimit) rồi ghép vào lần hỏi đã lưu: trang đã có thì thay,
   * trang mới thì thêm. Không đổi diễn biến (chỉ lần hỏi cả sơ đồ trang mới ghi). Chỉ nhận địa chỉ thuộc website.
   */
  async function inspectPages(urls: string[]): Promise<SearchConsoleIndexReport> {
    const previousReport = await readIndexReport();
    if (!previousReport) throw new SearchConsoleCheckError("Chưa kiểm tra lần nào: bấm Kiểm tra tất cả trước.");
    const current = await loadSession().catch((error: unknown) => { throw new SearchConsoleCheckError(explainError(error)); });
    if (!current) throw new SearchConsoleCheckError("Chưa nối Google Search Console.");
    const site = await siteUrl().catch(() => null);
    if (!site) throw new SearchConsoleCheckError("Chưa đặt địa chỉ website trong Cài đặt “Tên miền & SEO”.");
    const origin = new URL(site).origin;
    const targets = [...new Set(urls)];
    const outside = targets.find((url) => !URL.canParse(url) || new URL(url).origin !== origin);
    if (outside) throw new SearchConsoleCheckError(`Chỉ kiểm tra được trang của ${origin}: ${outside}`);
    let token: string;
    let property: string;
    try {
      token = await current.token();
      property = await resolveProperty(token, current.email);
    } catch (error) {
      throw new SearchConsoleCheckError(explainError(error, current.email));
    }
    const checkedAt = now().toISOString();
    let firstError: unknown;
    const results = await mapWithLimit(targets, inspectionConcurrency, async (url): Promise<SearchConsoleIndexItem | null> => {
      try {
        const response = urlInspectionResponseSchema.parse(await call(token, urlInspectionEndpoint, { body: { inspectionUrl: url, siteUrl: property, languageCode: "en-US" }, timeout: inspectionTimeoutMilliseconds }));
        return { ...toIndexItem(url, origin, response), checkedAt };
      } catch (error) {
        firstError ??= error;
        return null;
      }
    });
    const fresh = results.filter((item): item is SearchConsoleIndexItem => item !== null);
    if (!fresh.length) throw new SearchConsoleCheckError(explainError(firstError, current.email));
    if (firstError) logger.warn("Search Console: một số trang chọn kiểm tra không hỏi được.", { failed: targets.length - fresh.length, message: explainError(firstError) });
    // Đọc lại ngay trước khi ghi: lần hỏi cả sơ đồ trang có thể vừa xong trong lúc chờ Google.
    const latest = (await readIndexReport()) ?? previousReport;
    const byUrl = new Map(latest.items.map((item) => [item.url, item]));
    for (const item of fresh) byUrl.set(item.url, item);
    const answered = new Set(fresh.map((item) => item.url));
    const report: SearchConsoleIndexReport = { ...latest, items: [...byUrl.values()], unchecked: latest.unchecked.filter((url) => !answered.has(url)) };
    await indexReportStore?.save(report);
    return report;
  }

  // Lần hỏi cả sơ đồ trang đang chạy. Hỏi 70–200 trang có thể mất hơn một phút, quá hạn chờ của lớp chuyển tiếp CMS (30 giây)
  // và Cloudflare (100 giây), nên route chỉ chờ một lúc rồi để chạy tiếp, CMS hỏi lại trạng thái. Bấm thêm trong lúc chạy thì dùng chung, không hỏi Google hai lần.
  let runningCheck: Promise<SearchConsoleIndexReport> | null = null;
  let lastCheckFailure: string | null = null;

  /** Bắt đầu (hoặc nối vào) lần hỏi cả sơ đồ trang. Lỗi được ghi lại để indexCheckState trả cho CMS. */
  function startIndexCheck(): Promise<SearchConsoleIndexReport> {
    if (!runningCheck) {
      lastCheckFailure = null;
      runningCheck = checkIndex()
        .catch((error: unknown) => {
          lastCheckFailure = error instanceof SearchConsoleCheckError ? error.message : "Không hỏi được Google lúc này. Thử lại sau.";
          throw error;
        })
        .finally(() => { runningCheck = null; });
    }
    return runningCheck;
  }

  /** Đang hỏi cả sơ đồ trang không, và lý do lần hỏi gần nhất thất bại (null nếu không lỗi). */
  const indexCheckState = () => ({ checking: runningCheck !== null, failure: lastCheckFailure });

  /** Tình trạng trên Google của một trang (từ lần hỏi gần nhất), cho khung SEO ở màn sửa nội dung. */
  async function getPageIndex(path: string) {
    const report = await readIndexReport();
    const item = report?.items.find((entry) => entry.path === path || entry.path === `${path}/`);
    return item && report ? { ...item, checkedAt: item.checkedAt ?? report.checkedAt } : null;
  }

  const keySource = (current?: SessionInfo): SessionInfo["source"] => current?.source ?? (env.GOOGLE_SERVICE_ACCOUNT_JSON?.trim() ? "json" : env.GOOGLE_SERVICE_ACCOUNT_FILE?.trim() ? "file" : "cms");
  const propertyFromSetting = async () => Boolean(await propertyOverride());

  /** Cho màn Cài đặt Google Search Console và lệnh `pnpm gsc:check`: cấu hình đã đủ chưa, tài khoản thấy những website nào, thuộc tính nào được chọn. Không đọc từ bộ nhớ đệm. */
  async function runDiagnosis(): Promise<SearchConsoleDiagnosis> {
    try {
      const current = await loadSession();
      if (!current) return { configured: false };
      const email = current.email;
      const site = await siteUrl().catch(() => null);
      try {
        const token = await current.token();
        const entries = siteListResponseSchema.parse(await call(token, "/sites")).siteEntry ?? [];
        const property = (await propertyOverride()) || pickProperty(entries, site);
        if (!property) return { configured: true, source: keySource(current), propertyFromSetting: await propertyFromSetting(), email, sites: entries, websiteUrl: site ?? null, problem: explainError(new SearchConsoleSetupError(entries.length ? `Tài khoản “${email}” thấy ${entries.length} website nhưng không có website nào khớp địa chỉ ${site ?? "(chưa đặt)"}.` : `Tài khoản “${email}” chưa thấy website nào trong Search Console. Thêm email đó vào website ở Search Console (Cài đặt → Người dùng và quyền → Thêm người dùng).`), email) };
        const period = searchConsolePeriod(now());
        const rows = toQueries(await searchAnalytics(token, property, { ...period, dimensions: ["query"], rowLimit: 5 }));
        return { configured: true, source: keySource(current), propertyFromSetting: await propertyFromSetting(), email, sites: entries, websiteUrl: site ?? null, property, period, sampleQueries: rows.length };
      } catch (error) {
        return { configured: true, source: keySource(current), propertyFromSetting: await propertyFromSetting(), email, sites: [], websiteUrl: site ?? null, problem: explainError(error, email) };
      }
    } catch (error) {
      return { configured: true, source: keySource(), propertyFromSetting: await propertyFromSetting(), email: undefined, sites: [], websiteUrl: await siteUrl().catch(() => null) ?? null, problem: explainError(error) };
    }
  }

  // Nhiều người bấm "Kiểm tra kết nối" cùng lúc chỉ gọi Google một lần.
  let pendingDiagnosis: Promise<SearchConsoleDiagnosis> | undefined;
  function diagnose() {
    pendingDiagnosis ??= runDiagnosis().finally(() => { pendingDiagnosis = undefined; });
    return pendingDiagnosis;
  }

  return { getOverview, getPageQueries, diagnose, getReport, checkIndex, startIndexCheck, indexCheckState, inspectPages, getIndexReport: readIndexReport, getPageIndex, removeSitemap };
}
