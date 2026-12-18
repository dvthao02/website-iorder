import { headers } from "next/headers";
import { createAdminListPageSchema } from "@iorder/shared/server/shared/admin-list.contract";
import { supportDownloadListResponseSchema } from "@iorder/shared/server/support/support-downloads.contract";
import { adminPostListItemSchema, adminPostSchema, publicPostTypeSchema } from "@iorder/shared/server/posts/posts.contract";
import { adminOfferingListItemSchema, adminOfferingSchema, publicOfferingTypeSchema } from "@iorder/shared/server/offerings/offering-content.contract";
import { adminPageSchema, adminPagesPageSchema, pageListQuerySchema, type PageKindFilter } from "@iorder/shared/server/pages/pages.contract";
import { z } from "zod";
import { parseAdminDetailPayload } from "./admin-detail-payload";
import { cache } from "react";
import { mediaListQuerySchema, mediaListResponseSchema, type MediaListQuery } from "@iorder/shared/server/media/media.contract";
import { cmsUserListPageSchema, cmsUserListQuerySchema, cmsUserRoleOptionsSchema, type CmsUserListQuery } from "@iorder/shared/server/users/users.contract";
import { readSidebarPreferences, type SidebarPreferences } from "@iorder/shared/server/auth/cms-preferences.contract";
import { branchSiteRegistrySchema, branchSitesResponseSchema, branchSiteStatusMap, readBranchSiteStates, type BranchSiteRegistry, type BranchSitesResponse, type BranchSiteStatusMap } from "@iorder/shared/server/settings/branch-sites.contract";
import { cmsRoleListSchema } from "@iorder/shared/server/roles/roles.contract";
import type { CmsAction } from "@iorder/shared/server/auth/permissions";
import type { MatrixModule } from "@/components/admin/ui/role-permission-matrix";
import { partnerListPageSchema, partnerListQuerySchema, testimonialListPageSchema, testimonialListQuerySchema, type PartnerListQuery, type TestimonialListQuery } from "@iorder/shared/server/supporting/supporting.contract";

import type { VisitorVisitsOverview } from "@iorder/shared/server/visits/visits.contract";
import type { AnalyticsReport } from "@iorder/shared/server/analytics/analytics-report";
import type { VisitLogPage } from "@iorder/shared/server/visits/visits.contract";
import type { getAnalyticsDetails as getAnalyticsDetailsFromCore, getAnalyticsOverview as getAnalyticsOverviewFromCore } from "@iorder/shared/server/analytics/analytics.service";
import type { LocalBackupLibrary } from "@iorder/shared/server/backup/backup-library";
import type { BackupStatus, getBackupOverview as getBackupOverviewFromCore } from "@iorder/shared/server/backup/backup-status";
import { parseDashboardRange } from "@iorder/shared/server/dashboard/dashboard-range";
import type { getDashboardContentSummary as getDashboardContentSummaryFromCore } from "@iorder/shared/server/dashboard/dashboard-content.service";
import type { getRequestAdministrator as getRequestAdministratorFromCore } from "@iorder/shared/server/auth/request-administrator";
import type { getRecentAuditLogs as getRecentAuditLogsFromCore } from "@iorder/shared/server/audit/audit.service";
import type { getAuditLogsPage as getAuditLogsPageFromCore } from "@iorder/shared/server/audit/audit.service";
import { auditActorSchema, auditListPageSchema, auditListQuerySchema, type AuditListQuery } from "@iorder/shared/server/audit/audit.contract";
import { errorLogListPageSchema, errorLogListQuerySchema, type ErrorLogListPage, type ErrorLogListQuery } from "@iorder/shared/server/error-log/error-log.contract";
import type { getEquipment as getEquipmentFromCore, getEquipmentGroups as getEquipmentGroupsFromCore } from "@iorder/shared/server/equipment/equipment.service";
import type { getEquipmentPage as getEquipmentPageFromCore } from "@iorder/shared/server/equipment/equipment.service";
import type { getLeadsPage as getLeadsPageFromCore } from "@iorder/shared/server/leads/leads.service";
import { leadListItemSchema, leadListPageSchema, leadListQuerySchema, type LeadListQuery } from "@iorder/shared/server/leads/leads.contract";
import { reviveDates } from "./revive-dates";
import type { KeywordCandidate, KeywordSuggestionRow, TargetKeywordCoverage } from "@iorder/shared/server/seo-keywords/seo-keywords.service";
import type { TargetKeywordGroup } from "@iorder/shared/server/seo-keywords/seo-keywords";
import type { Backlink } from "@iorder/shared/server/backlinks/backlinks.contract";
import type { getAdminMedia as getAdminMediaFromCore } from "@iorder/shared/server/media/media.service";
import type { getAdminNavigation as getAdminNavigationFromCore } from "@iorder/shared/server/navigation/navigation.service";
import type { getPublishedNavigationTargets as getPublishedNavigationTargetsFromCore } from "@iorder/shared/server/navigation/navigation.service";
import { mainNavigationLocations, type NavigationLocation } from "@iorder/shared/server/navigation/navigation.contract";
import type { getAdminOfferingSummariesPage as getAdminOfferingsPageFromCore } from "@iorder/shared/server/offerings/offerings.service";
import type { getAdminPagesPage as getAdminPagesPageFromCore } from "@iorder/shared/server/pages/pages.service";
import type { getAdminPostSummariesPage as getAdminPostsPageFromCore } from "@iorder/shared/server/posts/posts.service";
import type { getAdminNotifications as getAdminNotificationsFromCore } from "@iorder/shared/server/dashboard/notifications.service";
import type { getPublishingReadiness as getPublishingReadinessFromCore } from "@iorder/shared/server/publishing-readiness/publishing-readiness.service";
import { seoAuditResultSchema } from "@iorder/shared/server/seo-audit/seo-audit.contract";
import type { SeoAuditResult } from "@iorder/shared/server/seo-audit/seo-audit";
import type { getRedirects as getRedirectsFromCore } from "@iorder/shared/server/redirects/redirects.service";
import type { getConsultForm as getConsultFormFromCore, getPromotionPopup as getPromotionPopupFromCore } from "@iorder/shared/server/settings/consult-popup.service";
import type { getExternalLinks as getExternalLinksFromCore } from "@iorder/shared/server/settings/external-links.service";
import type { getFooterConfig as getFooterConfigFromCore } from "@iorder/shared/server/settings/footer-config.service";
import { defaultFooterConfig } from "@iorder/shared/server/settings/footer-config.contract";
import { branchSiteFrameSchema, defaultBranchSiteFrame, type BranchSiteFrame } from "@iorder/shared/server/settings/branch-site-frame.contract";
import { branchMenuLocations, customBranchSiteInputs, findBranchSite, setBranchSites, type BranchSiteId } from "@iorder/shared/server/shared/branch-site-paths";
import type { TranslationOverview } from "@iorder/shared/server/translations/translations.contract";
import type { getSiteProfile as getSiteProfileFromCore } from "@iorder/shared/server/settings/profile.service";
import type { getPublishingConfig as getPublishingConfigFromCore } from "@iorder/shared/server/settings/publishing.service";
import type { getAdminSupportDownloads as getAdminSupportDownloadsFromCore } from "@iorder/shared/server/support/support-downloads.service";
import type { AdminAuthor } from "@iorder/shared/server/authors/authors.contract";
import type { getTaxonomy as getTaxonomyFromCore } from "@iorder/shared/server/taxonomy/taxonomy.service";
import { logger, normalizeRequestId, requestIdHeader } from "@iorder/shared/server/shared/logger";

const backendUrl = (process.env.BACKEND_URL ?? "http://localhost:3002").replace(/\/$/, "");
export const administratorSessionCookieName = "iorder_admin_session";

type Administrator = NonNullable<Awaited<ReturnType<typeof getRequestAdministratorFromCore>>>;
type AnalyticsOverview = Awaited<ReturnType<typeof getAnalyticsOverviewFromCore>>;
type AnalyticsDetails = Awaited<ReturnType<typeof getAnalyticsDetailsFromCore>>;
type DashboardContentSummary = Awaited<ReturnType<typeof getDashboardContentSummaryFromCore>>;
type PublishingReadiness = Awaited<ReturnType<typeof getPublishingReadinessFromCore>>;
type AdminNotifications = Awaited<ReturnType<typeof getAdminNotificationsFromCore>>;
type AdminOfferingsPage = Awaited<ReturnType<typeof getAdminOfferingsPageFromCore>>;
type AdminPagesPage = Awaited<ReturnType<typeof getAdminPagesPageFromCore>>;
type AdminPostsPage = Awaited<ReturnType<typeof getAdminPostsPageFromCore>>;
type Equipment = Awaited<ReturnType<typeof getEquipmentFromCore>>;
type EquipmentPage = Awaited<ReturnType<typeof getEquipmentPageFromCore>>;
type EquipmentGroups = Awaited<ReturnType<typeof getEquipmentGroupsFromCore>>;
type LeadsPage = Awaited<ReturnType<typeof getLeadsPageFromCore>>;
type SupportDownloads = Awaited<ReturnType<typeof getAdminSupportDownloadsFromCore>>;
type Taxonomy = Awaited<ReturnType<typeof getTaxonomyFromCore>>;
type Navigation = Awaited<ReturnType<typeof getAdminNavigationFromCore>>;
type NavigationTargets = Awaited<ReturnType<typeof getPublishedNavigationTargetsFromCore>>;
type SiteProfile = Awaited<ReturnType<typeof getSiteProfileFromCore>>;
type PublishingConfig = Awaited<ReturnType<typeof getPublishingConfigFromCore>>;
type ExternalLinks = Awaited<ReturnType<typeof getExternalLinksFromCore>>;
type FooterConfig = Awaited<ReturnType<typeof getFooterConfigFromCore>>;
type ConsultForm = Awaited<ReturnType<typeof getConsultFormFromCore>>;
type PromotionPopup = Awaited<ReturnType<typeof getPromotionPopupFromCore>>;
type Redirects = Awaited<ReturnType<typeof getRedirectsFromCore>>;
type AdminMedia = Awaited<ReturnType<typeof getAdminMediaFromCore>>;
type AuditLogs = Awaited<ReturnType<typeof getRecentAuditLogsFromCore>>;
const emptyContentStat = { missingSeo: 0, pending: 0, published: 0, scheduled: 0, total: 0 };

type DashboardPayload = { administrator: Administrator; analytics: AnalyticsOverview; readiness: PublishingReadiness; auditLogs: AuditLogs; content: DashboardContentSummary; backup: BackupStatus | null };
type EquipmentPayload = { result: EquipmentPage; equipmentGroups: EquipmentGroups };
type EquipmentGroupsPayload = { equipmentGroups: EquipmentGroups };


// null: 401/403 (chưa đăng nhập hoặc thiếu quyền module); undefined: 404 (không có bản ghi).
const getBackendJson = cache(async (path: string): Promise<unknown | null | undefined> => {
  const requestHeaders = await headers();
  const forwarded: Record<string, string> = {};
  const cookie = requestHeaders.get("cookie");
  if (cookie) forwarded.cookie = cookie;
  // Cùng mã request với trang CMS đang render để nối log CMS ↔ Backend.
  const requestId = normalizeRequestId(requestHeaders.get(requestIdHeader));
  if (requestId) forwarded[requestIdHeader] = requestId;
  const backendPath = path.split("?")[0];
  let response: Response;
  try {
    // Backend treo (thường do mất kết nối database) thì báo lỗi sau 15 giây thay vì để trang CMS đứng tới 5 phút.
    response = await fetch(`${backendUrl}${path}`, { headers: forwarded, cache: "no-store", signal: AbortSignal.timeout(15_000) });
  } catch (error) {
    const timedOut = error instanceof DOMException && error.name === "TimeoutError";
    logger.error(timedOut ? "Backend không phản hồi trong 15 giây." : "Không kết nối được Backend.", { requestId: requestId ?? undefined, backendPath, error });
    throw new Error(timedOut ? "Backend không phản hồi (có thể database đang không kết nối được). Vui lòng thử lại sau ít phút." : "Không thể tải dữ liệu CMS từ Backend. Vui lòng thử lại.");
  }
  // 401: not signed in; 403: the role lacks this module. Pages fall back to empty
  // data instead of crashing; the API stays the authority.
  if (response.status === 401 || response.status === 403) return null;
  if (response.status === 404) return undefined;
  if (!response.ok) {
    logger.error("Backend trả lỗi khi CMS tải dữ liệu.", { requestId: requestId ?? undefined, backendPath, status: response.status });
    throw new Error("Không thể tải dữ liệu CMS từ Backend. Vui lòng thử lại.");
  }
  return reviveDates(await response.json());
});

async function getData<T>(path: string): Promise<T | null | undefined> { return (await getBackendJson(path)) as T | null | undefined; }
// Chi tiết theo id: 404 → undefined để trang gọi notFound(); phản hồi lạ vẫn báo lỗi.
async function getDetail<S extends z.ZodType<{ id: string }>>(path: string, key: string, schema: S, id: string): Promise<z.output<S> | undefined> {
  const payload = await getData<unknown>(path);
  return payload === undefined ? undefined : parseAdminDetailPayload(payload, key, schema as unknown as z.ZodType<z.output<S>>, id);
}
// `days`: khoảng thời gian của bộ lọc thống kê (7/30/90). Các hàm cùng trang phải truyền cùng giá trị để chung một yêu cầu (Next gộp các GET giống nhau).
async function getDashboard(days?: number) { return getData<DashboardPayload>(days ? `/api/v1/admin/dashboard?days=${days}` : "/api/v1/admin/dashboard"); }
async function getEquipmentPayload(query = "") { return getData<EquipmentPayload>(`/api/v1/admin/equipment${query}`); }
async function getEquipmentGroupsPayload() { return getData<EquipmentGroupsPayload>("/api/v1/admin/equipment?groupsOnly=1"); }

export async function getCurrentAdministrator(token?: string): Promise<Administrator | null> { void token; return (await getData<{ administrator: Administrator }>("/api/v1/admin/session"))?.administrator ?? null; }
export async function getRequestAdministrator() { return getCurrentAdministrator(); }
export async function getAnalyticsOverview(days?: number): Promise<AnalyticsOverview> { return (await getDashboard(days))?.analytics ?? { connection: "not_connected", periodDays: parseDashboardRange(days ?? 7) }; }
// Chi tiết người truy cập cho trang Thống kê truy cập; lỗi gọi Backend thì coi như chưa kết nối để trang vẫn hiện phần số liệu chính.
export async function getAnalyticsDetails(days?: number): Promise<AnalyticsDetails> {
  const periodDays = parseDashboardRange(days ?? 7);
  return (await getData<{ details: AnalyticsDetails }>(`/api/v1/admin/analytics?days=${periodDays}`))?.details ?? { connection: "not_connected", periodDays };
}
// Báo cáo một tab của trang Thống kê truy cập (khoảng tùy chọn + bộ lọc đã nằm trong `search`). Backend lỗi thì coi như lỗi thu thập để trang báo trạng thái lỗi riêng, không trộn với "chưa kết nối".
export async function getAnalyticsReport(search: URLSearchParams): Promise<AnalyticsReport> {
  try {
    return (await getData<{ report: AnalyticsReport }>(`/api/v1/admin/analytics/report?${search}`))?.report ?? { connection: "not_connected" };
  } catch {
    return { connection: "error", message: "Không kết nối được Backend để lấy số liệu truy cập. Vui lòng thử lại." };
  }
}
// Nhật ký IP có phân trang ở máy chủ (cần system.view): không có quyền thì null; Backend lỗi thì ném lỗi để trang hiện trạng thái lỗi.
export async function getVisitorLog(search: URLSearchParams): Promise<VisitLogPage | null> {
  return (await getData<{ log: VisitLogPage }>(`/api/v1/admin/visitor-ips?${search}`))?.log ?? null;
}
// Địa chỉ IP khách truy cập (cần system.view): không có quyền hoặc Backend lỗi thì null và trang ẩn phần này.
export async function getVisitorVisits(): Promise<VisitorVisitsOverview | null> {
  try { return (await getData<{ overview: VisitorVisitsOverview }>("/api/v1/admin/visitor-ips"))?.overview ?? null; } catch { return null; }
}
// Chuông thông báo: endpoint nhẹ, không tải cả dashboard ở mỗi lần điều hướng.
// Chuông thông báo là phần phụ của layout: lỗi ở đây không được làm hỏng mọi trang CMS.
// Tùy chỉnh thanh bên của tài khoản đang đăng nhập; lỗi gọi Backend thì dùng thanh bên mặc định, CMS vẫn mở được.
export async function getOwnSidebarPreferences(): Promise<SidebarPreferences> {
  try {
    return readSidebarPreferences({ sidebar: (await getData<{ sidebar?: unknown }>("/api/v1/admin/account/preferences"))?.sidebar });
  } catch {
    return readSidebarPreferences(null);
  }
}
/**
 * Website nhánh tạo ở CMS và trạng thái của mọi nhánh: mỗi lượt vẽ trang hỏi Backend một lần rồi nạp lại khuôn (branch-site-paths.ts), để đường dẫn,
 * nhãn và thanh bên biết nhánh vừa tạo. Trang dùng hàm đường dẫn của nhánh gọi `ensureBranchSites()` trước. Lỗi thì giữ danh sách đang có và coi mọi
 * nhánh đang bật, CMS vẫn mở được.
 */
export const getBranchSiteRegistry = cache(async (): Promise<BranchSiteRegistry> => {
  let statuses: Record<string, { status: BranchSiteStatusMap[string]; changedAt: null }> | null = null;
  try {
    const parsed = branchSiteRegistrySchema.safeParse(await getData<unknown>("/api/v1/admin/branch-sites/status"));
    if (parsed.success) {
      setBranchSites(parsed.data.custom);
      statuses = Object.fromEntries(Object.entries(parsed.data.statuses).map(([id, status]) => [id, { status, changedAt: null }]));
    }
  } catch { /* giữ danh sách đang có */ }
  return { custom: customBranchSiteInputs(), statuses: branchSiteStatusMap(readBranchSiteStates(statuses)) };
});
export async function ensureBranchSites() { await getBranchSiteRegistry(); }
/** Trạng thái website nhánh cho thanh bên (ẩn nhánh đã xóa, đánh dấu nhánh đang tắt). */
export async function getBranchSiteStatuses(): Promise<BranchSiteStatusMap> { return (await getBranchSiteRegistry()).statuses; }
/** Danh sách website nhánh kèm số liệu (CMS › Website nhánh). */
export async function getBranchSitesOverview(): Promise<BranchSitesResponse | null> {
  // getData đổi chuỗi ngày ISO thành Date; thẻ nhánh (máy khách) cần chuỗi nên đưa về JSON trước khi kiểm schema.
  const payload = await getData<unknown>("/api/v1/admin/branch-sites");
  const parsed = branchSitesResponseSchema.safeParse(payload == null ? payload : JSON.parse(JSON.stringify(payload)));
  return parsed.success ? parsed.data : null;
}
export async function getAdminNotifications(): Promise<AdminNotifications> {
  try {
    return (await getData<{ notifications: AdminNotifications }>("/api/v1/admin/notifications"))?.notifications ?? [];
  } catch {
    return [];
  }
}
// null khi người xem không có settings.view.
export async function getBackupStatus(days?: number): Promise<BackupStatus | null> { return (await getDashboard(days))?.backup ?? null; }
type BackupOverview = Awaited<ReturnType<typeof getBackupOverviewFromCore>>;
// local: bản sao lưu đang nằm trên đĩa máy này; null khi database không chạy cục bộ (CMS ẩn các mục tương ứng).
export async function getBackupOverview(): Promise<(BackupOverview & { scheduled: boolean; local: LocalBackupLibrary | null; oneClick: boolean; scheduleSupported: boolean }) | null> {
  const payload = await getData<{ backup: BackupOverview; scheduled: boolean; local: LocalBackupLibrary | null; oneClick?: boolean; scheduleSupported?: boolean }>("/api/v1/admin/backup");
  // oneClick: sao lưu một cú bấm chạy được (CMS cùng máy với database); API cũ chưa trả trường này thì coi như có, như trước.
  // scheduleSupported: API cũ chưa trả trường này thì coi như có, như trước.
  return payload ? { ...payload.backup, scheduled: payload.scheduled, local: payload.local ?? null, oneClick: payload.oneClick ?? true, scheduleSupported: payload.scheduleSupported ?? true } : null;
}
export async function getPublishingReadiness(days?: number): Promise<PublishingReadiness> { return (await getDashboard(days))?.readiness ?? []; }
// null: người xem không có quyền (403) — màn chỉ ẩn phần kiểm tra SEO.
export async function getSeoAudit(): Promise<SeoAuditResult | null> {
  const payload = await getData<{ audit: unknown }>("/api/v1/admin/seo-audit");
  if (!payload) return null;
  // getData đổi chuỗi ngày (khóa kết thúc bằng At, ví dụ modifiedAt) thành Date; schema cần chuỗi nên đưa về JSON trước khi kiểm.
  const parsed = seoAuditResultSchema.safeParse(JSON.parse(JSON.stringify(payload.audit)));
  if (!parsed.success) {
    logger.error("Phản hồi kiểm tra SEO không khớp schema.", { issue: parsed.error.issues[0] ? `${parsed.error.issues[0].path.join(".")}: ${parsed.error.issues[0].message}` : undefined });
    throw new Error("Phản hồi kiểm tra SEO không hợp lệ. Vui lòng tải lại.");
  }
  return parsed.data;
}
/** Đề xuất từ khóa SEO cho phần mềm, giải pháp, thiết bị (chỉ đọc; duyệt ở màn Từ khóa SEO). */
type SeoKeywordsOverview = { items: KeywordSuggestionRow[]; targets: TargetKeywordGroup[]; targetsVersion?: number; coverage?: TargetKeywordCoverage[]; candidates?: KeywordCandidate[] };
export async function getSeoKeywordSuggestions(): Promise<SeoKeywordsOverview | null> {
  return (await getData<SeoKeywordsOverview>("/api/v1/admin/seo-keywords")) ?? null;
}
export async function getBacklinks(): Promise<Backlink[] | null> { return (await getData<{ items: Backlink[] }>("/api/v1/admin/backlinks"))?.items ?? null; }
export async function getRecentAuditLogs(): Promise<AuditLogs> { return (await getDashboard())?.auditLogs ?? []; }
// Bỏ tham số rỗng/undefined để URL gọi Backend gọn và không gửi chuỗi "undefined".
function listParams(query: Record<string, unknown>, extra: Record<string, string> = {}) {
  const params = new URLSearchParams(extra);
  for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  return params;
}

export async function getAuditLogsPage(input: AuditListQuery): Promise<Awaited<ReturnType<typeof getAuditLogsPageFromCore>> & { actors: z.infer<typeof auditActorSchema>[] }> {
  const query = auditListQuerySchema.parse(input);
  const params = listParams(query);
  const data = await getData<{ result: Awaited<ReturnType<typeof getAuditLogsPageFromCore>>; actors?: unknown }>(`/api/v1/admin/audit?${params}`);
  if (!data?.result || !Array.isArray(data.result.items)) throw new Error("Không tải được nhật ký. Vui lòng đăng nhập lại hoặc thử lại.");
  const parsed = auditListPageSchema.safeParse(data.result);
  if (!parsed.success || parsed.data.page !== query.page || parsed.data.pageSize !== query.pageSize || (query.entityType && parsed.data.items.some(row => row.entityType !== query.entityType))) throw new Error("Dữ liệu phân trang nhật ký không hợp lệ. Vui lòng thử lại.");
  return { ...parsed.data, actors: z.array(auditActorSchema).catch([]).parse(data.actors) };
}
export async function getErrorLogsPage(input: Partial<ErrorLogListQuery>): Promise<ErrorLogListPage> {
  const query = errorLogListQuerySchema.parse(input);
  const data = await getData<{ result: unknown }>(`/api/v1/admin/error-logs?${listParams(query)}`);
  const parsed = errorLogListPageSchema.safeParse(data?.result);
  if (!parsed.success || parsed.data.page !== query.page || parsed.data.pageSize !== query.pageSize) throw new Error("Không tải được nhật ký lỗi. Vui lòng đăng nhập lại hoặc thử lại.");
  return parsed.data;
}
export async function getDashboardContentSummary(days?: number): Promise<DashboardContentSummary> { return (await getDashboard(days))?.content ?? { pages: emptyContentStat, posts: emptyContentStat, offerings: { products: emptyContentStat, solutions: emptyContentStat }, equipment: emptyContentStat, downloads: { enabled: 0, total: 0 }, leads: { new: 0, total: 0 }, recent: [], activity: [], leadsDaily: [] }; }

export async function getAdminOfferingsPage(params: { page?: string | number; pageSize?: string | number; query?: string; status?: string; type?: string; sort?: string; dir?: string } = {}): Promise<AdminOfferingsPage> {
  const input = pageListQuerySchema.extend({ type: publicOfferingTypeSchema.optional() }).parse({ ...params, status: params.status || undefined, type: params.type || undefined });
  const query = new URLSearchParams();
  Object.entries(input).forEach(([key, value]) => { if (value !== undefined && value !== "") query.set(key, String(value)); });
  query.set("view", "summary");
  const payload = await getData<{ result: unknown }>(`/api/v1/admin/offerings?${query.toString()}`);
  const parsed = createAdminListPageSchema(adminOfferingListItemSchema).safeParse(payload?.result);
  if (!parsed.success || parsed.data.page !== input.page || parsed.data.pageSize !== input.pageSize || parsed.data.items.some(item => (input.status && item.status !== input.status) || (input.type && item.type !== input.type))) throw new Error("Phản hồi danh sách sản phẩm, giải pháp hoặc dịch vụ không hợp lệ. Vui lòng thử lại.");
  return parsed.data;
}
export async function getAdminOfferingById(id: string) { return getDetail(`/api/v1/admin/offerings/${encodeURIComponent(id)}`, "offering", adminOfferingSchema, id); }
export async function getAdminPages(): Promise<AdminPagesPage["items"]> { return (await getAdminPagesPage())?.items ?? []; }
export async function getAdminPagesPage(params: { page?: string | number; pageSize?: string | number; query?: string; status?: string; kind?: PageKindFilter; sort?: string; dir?: string } = {}): Promise<AdminPagesPage> {
  const input = pageListQuerySchema.parse({ ...params, status: params.status || undefined });
  const query = new URLSearchParams();
  Object.entries(input).forEach(([key, value]) => { if (value !== undefined && value !== "") query.set(key, String(value)); });
  const payload = await getData<{ result: unknown }>(`/api/v1/admin/pages?${query.toString()}`);
  const parsed = adminPagesPageSchema.safeParse(payload?.result);
  if (!parsed.success || parsed.data.page !== input.page || parsed.data.pageSize !== input.pageSize || (input.status && parsed.data.items.some(page => page.status !== input.status))) throw new Error("Phản hồi danh sách trang không hợp lệ. Vui lòng thử lại.");
  return parsed.data;
}
// Trang hệ thống theo slug (ví dụ trang danh sách mở từ module). null: chưa tạo hoặc không có quyền xem.
export async function getAdminSystemPageBySlug(slug: string) {
  const payload = await getData<{ page: unknown }>(`/api/v1/admin/pages?slug=${encodeURIComponent(slug)}`);
  if (!payload?.page) return null;
  const parsed = adminPageSchema.safeParse(payload.page);
  if (!parsed.success || parsed.data.slug !== slug) throw new Error("Phản hồi trang hệ thống không hợp lệ. Vui lòng tải lại.");
  return parsed.data;
}
export async function getAdminPageById(id: string) { return getDetail(`/api/v1/admin/pages/${encodeURIComponent(id)}`, "page", adminPageSchema, id); }
export async function getAdminPostsPage(params: { excludeType?: string; page?: string | number; pageSize?: string | number; query?: string; status?: string; type?: string; sort?: string; dir?: string; categoryId?: string; tagId?: string } = {}): Promise<AdminPostsPage> {
  const input = pageListQuerySchema.extend({ type: publicPostTypeSchema.optional(), excludeType: publicPostTypeSchema.optional(), categoryId: z.string().uuid().optional().catch(undefined), tagId: z.string().uuid().optional().catch(undefined) }).parse({ ...params, status: params.status || undefined, type: params.type || undefined, excludeType: params.excludeType || undefined });
  const query = new URLSearchParams();
  Object.entries(input).forEach(([key, value]) => { if (value !== undefined && value !== "") query.set(key, String(value)); });
  query.set("view", "summary");
  const payload = await getData<{ result: unknown }>(`/api/v1/admin/posts?${query.toString()}`);
  const parsed = createAdminListPageSchema(adminPostListItemSchema).safeParse(payload?.result);
  if (!parsed.success || parsed.data.page !== input.page || parsed.data.pageSize !== input.pageSize || parsed.data.items.some(item => (input.status && item.status !== input.status) || (input.type && item.type !== input.type) || (input.excludeType && item.type === input.excludeType))) throw new Error("Phản hồi danh sách bài viết không hợp lệ. Vui lòng thử lại.");
  return parsed.data;
}
export async function getAdminPostById(id: string) { return getDetail(`/api/v1/admin/posts/${encodeURIComponent(id)}`, "post", adminPostSchema, id); }
export async function getEquipment(publicOnly = false): Promise<Equipment> { void publicOnly; return (await getEquipmentPage({ pageSize: 100 })).items; }
export async function getEquipmentPage(params: { groupId?: string; page?: string | number; pageSize?: string | number; query?: string; status?: string; sort?: string; dir?: string } = {}): Promise<EquipmentPage> {
  return (await getEquipmentPageWithGroups(params)).result;
}
export async function getEquipmentPageWithGroups(params: { groupId?: string; site?: string; page?: string | number; pageSize?: string | number; query?: string; status?: string; sort?: string; dir?: string } = {}): Promise<EquipmentPayload> {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => { if (value !== undefined && value !== "") query.set(key, String(value)); });
  return (await getEquipmentPayload(`?${query.toString()}`)) ?? { result: { items: [], page: 1, pageSize: 25, total: 0, totalPages: 1 }, equipmentGroups: [] };
}
export async function getEquipmentById(id: string): Promise<Equipment[number] | undefined> { return (await getData<{ equipment: Equipment[number] }>(`/api/v1/admin/equipment/${encodeURIComponent(id)}`))?.equipment; }
export async function getEquipmentGroups(): Promise<EquipmentGroups> { return (await getEquipmentGroupsPayload())?.equipmentGroups ?? []; }
export async function getLeadsPage(input: LeadListQuery): Promise<LeadsPage> {
  const query = leadListQuerySchema.parse(input);
  const params = listParams(query);
  const data = await getData<{ result: LeadsPage }>(`/api/v1/admin/leads?${params}`);
  if (!data?.result || !Array.isArray(data.result.items)) throw new Error("Không tải được danh sách liên hệ. Vui lòng đăng nhập lại hoặc thử lại.");
  const parsed = leadListPageSchema.safeParse(data.result);
  if (!parsed.success || parsed.data.total !== parsed.data.counts[query.status] || parsed.data.page !== query.page || parsed.data.pageSize !== query.pageSize || (query.status !== "all" && parsed.data.items.some(row => row.status !== query.status))) throw new Error("Dữ liệu phân trang liên hệ không hợp lệ. Vui lòng thử lại.");
  return parsed.data;
}
/** Một liên hệ cho khung chi tiết (mở từ thông báo, kể cả khi không nằm ở trang danh sách đang xem); null nếu không có hoặc đã xóa. */
export async function getLeadDetail(id: string): Promise<LeadsPage["items"][number] | null> {
  const data = await getData<{ lead: unknown }>(`/api/v1/admin/leads/${encodeURIComponent(id)}`);
  const parsed = leadListItemSchema.safeParse(data?.lead);
  return parsed.success ? parsed.data : null;
}
export async function getAdminSupportDownloads(): Promise<SupportDownloads> {
  const parsed = supportDownloadListResponseSchema.safeParse(await getData<unknown>("/api/v1/admin/support-downloads"));
  if (!parsed.success) throw new Error("Phản hồi danh sách tài nguyên không hợp lệ. Vui lòng tải lại.");
  return parsed.data.downloads;
}
// Danh sách tác giả bài viết (CMS). Cùng quyền xem với Bài viết.
export async function getAuthors(): Promise<AdminAuthor[]> { return (await getData<{ authors: AdminAuthor[] }>("/api/v1/admin/authors"))?.authors ?? []; }
// Lựa chọn cho màn soạn bài: chuyên mục, thẻ và tác giả. Không lấy được tác giả (lỗi tạm) thì soạn bài vẫn dùng được.
export async function getPostEditorChoices() {
  const [taxonomy, authors] = await Promise.all([getTaxonomy(), getAuthors().catch(() => [] as AdminAuthor[])]);
  return { ...taxonomy, authors: authors.map(({ id, name, jobTitle, isEnabled }) => ({ id, name, jobTitle, isEnabled })) };
}
export async function getTaxonomy(): Promise<Taxonomy> { return (await getData<{ taxonomy: Taxonomy }>("/api/v1/admin/taxonomy"))?.taxonomy ?? { categories: [], tags: [] }; }
export async function getAdminNavigation(location = "header"): Promise<Navigation> { return (await getData<{ menu: Navigation }>(`/api/v1/admin/navigation?location=${encodeURIComponent(location)}`))?.menu ?? { id: null, location: "header", version: 0, items: [] }; }
/** Mọi vị trí menu: website chính và menu của từng website nhánh (trình sửa menu giữ bản nháp của mọi vị trí; mỗi màn chỉ mở các vị trí của website đó). */
export async function getAllAdminNavigation() {
  await ensureBranchSites();
  const locations: NavigationLocation[] = [...mainNavigationLocations, ...branchMenuLocations()];
  const entries = await Promise.all(locations.map(async (location) => [location, await getAdminNavigation(location)] as const));
  return Object.fromEntries(entries) as Record<NavigationLocation, Navigation>;
}
export async function getPublishedNavigationTargets(): Promise<NavigationTargets> { return (await getData<{ targets: NavigationTargets }>("/api/v1/admin/navigation/targets"))?.targets ?? []; }
export async function getSiteProfile(): Promise<SiteProfile> { return (await getData<{ profile: SiteProfile }>("/api/v1/admin/profile"))?.profile ?? null; }
export async function getPublishingConfig(): Promise<PublishingConfig> { return (await getData<{ config: PublishingConfig }>("/api/v1/admin/publishing-config"))?.config ?? { siteUrl: null, defaultTitle: null, defaultDescription: null, defaultOgMediaId: null, allowSearchIndexing: false, googleSiteVerification: null, aiSearchAccess: true, aiTrainingAccess: true }; }
/** Tổng quan bản dịch (số câu cần dịch, mỗi ngôn ngữ đã dịch bao nhiêu); null khi Backend không trả được. */
export async function getTranslationOverview(): Promise<TranslationOverview | null> { return (await getData<{ overview: TranslationOverview }>("/api/v1/admin/translations"))?.overview ?? null; }
export async function getExternalLinks(): Promise<ExternalLinks> { return (await getData<{ links: ExternalLinks }>("/api/v1/admin/external-links"))?.links ?? null; }
export async function getFooterConfig(): Promise<FooterConfig> { return (await getData<{ config: FooterConfig }>("/api/v1/admin/footer-config"))?.config ?? defaultFooterConfig; }
// Phiên bản dữ liệu cấu hình cho optimistic concurrency; dùng lại response đã cache ở cùng request.
async function getSettingVersion(path: string) { const version = (await getData<{ version?: unknown }>(path))?.version; return typeof version === "number" ? version : 0; }
export async function getSiteProfileVersion() { return getSettingVersion("/api/v1/admin/profile"); }
export async function getPublishingConfigVersion() { return getSettingVersion("/api/v1/admin/publishing-config"); }
export async function getConsultForm(): Promise<ConsultForm> { return (await getData<{ form: ConsultForm }>("/api/v1/admin/consult-form"))?.form ?? null; }
export async function getConsultFormVersion() { return getSettingVersion("/api/v1/admin/consult-form"); }
export async function getPromotionPopup(): Promise<PromotionPopup> { return (await getData<{ promotion: PromotionPopup }>("/api/v1/admin/promotion-popup"))?.promotion ?? null; }
export async function getPromotionPopupVersion() { return getSettingVersion("/api/v1/admin/promotion-popup"); }
export async function getExternalLinksVersion() { return getSettingVersion("/api/v1/admin/external-links"); }
export async function getFooterConfigVersion() { return getSettingVersion("/api/v1/admin/footer-config"); }
/** Khung của một website nhánh (tên, logo, nút header, liên hệ) kèm phiên bản để lưu; lỗi hoặc chưa lưu thì dùng khung mặc định. */
export async function getBranchSiteFrame(id: BranchSiteId): Promise<{ frame: BranchSiteFrame; version: number }> {
  const data = await getData<{ frame?: unknown; version?: unknown }>(`/api/v1/admin/branch-sites/${id}/frame`);
  const frame = branchSiteFrameSchema.safeParse(data?.frame);
  return { frame: frame.success ? frame.data : defaultBranchSiteFrame(findBranchSite(id) ?? { name: id }), version: typeof data?.version === "number" ? data.version : 0 };
}
export async function getRedirects(): Promise<Redirects> { return (await getData<{ redirects: Redirects }>("/api/v1/admin/redirects"))?.redirects ?? []; }
export async function getPartnersPage(input: PartnerListQuery) {
  const query = partnerListQuerySchema.parse(input);
  const params = listParams(query, { kind: "partners" });
  const data = await getData<{ kind: string; result: unknown }>(`/api/v1/admin/supporting?${params}`);
  const parsed = partnerListPageSchema.safeParse(data?.result);
  if (data?.kind !== "partners" || !parsed.success || parsed.data.page !== query.page || parsed.data.pageSize !== query.pageSize || parsed.data.items.some(row => (query.visibility !== "all" && row.isEnabled !== (query.visibility === "enabled")) || (query.partnerKind !== "all" && row.kind !== query.partnerKind))) {
    throw new Error("Không tải được trang đối tác hợp lệ. Vui lòng đăng nhập lại hoặc thử lại.");
  }
  return parsed.data;
}
export async function getTestimonialsPage(input: TestimonialListQuery) {
  const query = testimonialListQuerySchema.parse(input);
  const params = listParams(query, { kind: "testimonials" });
  const data = await getData<{ kind: string; result: unknown }>(`/api/v1/admin/supporting?${params}`);
  const parsed = testimonialListPageSchema.safeParse(data?.result);
  if (data?.kind !== "testimonials" || !parsed.success || parsed.data.page !== query.page || parsed.data.pageSize !== query.pageSize || parsed.data.items.some(row => query.visibility !== "all" && row.isEnabled !== (query.visibility === "enabled"))) {
    throw new Error("Không tải được trang đánh giá hợp lệ. Vui lòng đăng nhập lại hoặc thử lại.");
  }
  return parsed.data;
}
export async function getAdminMediaPage(input: Partial<MediaListQuery> = {}) {
  const query = mediaListQuerySchema.parse(input);
  const params = listParams(query);
  const result = await getData<{ assets: AdminMedia; page: number; pageSize: number; total: number; totalPages: number }>(`/api/v1/admin/media?${params}`);
  if (!result) throw new Error("Không tải được trang thư viện tệp.");
  const parsed = mediaListResponseSchema.safeParse(result);
  if (!parsed.success) throw new Error("Dữ liệu trang thư viện tệp không hợp lệ.");
  return parsed.data;
}
export async function getCmsUsersPage(input: CmsUserListQuery) {
  const query = cmsUserListQuerySchema.parse(input);
  const params = listParams(query);
  const data = await getData<{ result: unknown; roles: unknown }>(`/api/v1/admin/users?${params}`);
  const parsed = cmsUserListPageSchema.safeParse(data?.result);
  if (!parsed.success || parsed.data.page !== query.page || parsed.data.pageSize !== query.pageSize || parsed.data.items.some(user => (query.status !== "all" && user.status !== query.status) || (query.role !== "all" && user.role !== query.role))) {
    throw new Error("Không tải được trang tài khoản hợp lệ. Vui lòng đăng nhập lại hoặc thử lại.");
  }
  const roles = cmsUserRoleOptionsSchema.safeParse(data?.roles);
  if (!roles.success) throw new Error("Không tải được danh sách vai trò. Vui lòng thử lại.");
  return { page: parsed.data, roles: roles.data };
}

export async function getCmsRolesPayload() {
  const data = await getData<{ roles: unknown; modules: unknown; actionLabels: unknown }>("/api/v1/admin/roles");
  const roles = cmsRoleListSchema.safeParse(data?.roles);
  if (!roles.success || !Array.isArray(data?.modules) || !data?.actionLabels || typeof data.actionLabels !== "object") {
    throw new Error("Không tải được danh sách vai trò. Vui lòng đăng nhập lại hoặc thử lại.");
  }
  return { roles: roles.data, modules: data.modules as MatrixModule[], actionLabels: data.actionLabels as Record<CmsAction, string> };
}
