import type { PublicAuthor } from "@iorder/shared/server/authors/authors.contract";
import type { PublicOfferingDetail, PublicOfferingSummary } from "@iorder/shared/server/offerings/offering-content.contract";
import type { PublicPostDetail, PublicPostSummary, PublicPostType } from "@iorder/shared/server/posts/posts.contract";
import type { getEquipment as getEquipmentFromService } from "@iorder/shared/server/equipment/equipment.service";
import type { getMediaById as getMediaByIdFromService } from "@iorder/shared/server/media/media.service";
import type { getNavigation as getNavigationFromService } from "@iorder/shared/server/navigation/navigation.service";
import type { getPublishedPage as getPublishedPageFromService, getPublishedPageSummaries as getPublishedPageSummariesFromService } from "@iorder/shared/server/pages/pages.service";
import type { getCatalogContent as getCatalogContentFromService } from "@iorder/shared/server/settings/catalog-content.service";
import type { getConsultPopup as getConsultPopupFromService } from "@iorder/shared/server/settings/consult-popup.service";
import type { getExternalLinks as getExternalLinksFromService } from "@iorder/shared/server/settings/external-links.service";
import type { getFooterConfig as getFooterConfigFromService } from "@iorder/shared/server/settings/footer-config.service";
import { defaultFooterConfig } from "@iorder/shared/server/settings/footer-config.contract";
import { defaultBranchSiteFrame, type BranchSiteFrame } from "@iorder/shared/server/settings/branch-site-frame.contract";
import { findBranchSite, listBranchSites, setBranchSites, type BranchSite, type CustomBranchSiteInput } from "@iorder/shared/server/shared/branch-site-paths";
import { branchSiteStatusOf, type BranchSiteId, type BranchSiteStatusMap } from "@iorder/shared/server/settings/branch-sites.contract";
import type { getListingContent as getListingContentFromService } from "@iorder/shared/server/settings/listing-content.service";
import type { getPublishingConfig as getPublishingConfigFromService } from "@iorder/shared/server/settings/publishing.service";
import type { getSiteProfile as getSiteProfileFromService } from "@iorder/shared/server/settings/profile.service";
import type { getEnabledSupportDownloads as getEnabledSupportDownloadsFromService } from "@iorder/shared/server/support/support-downloads.service";
import type { getPartners as getPartnersFromService, getTestimonials as getTestimonialsFromService } from "@iorder/shared/server/supporting/supporting.service";
import type { getTaxonomy as getTaxonomyFromService } from "@iorder/shared/server/taxonomy/taxonomy.service";
import { publicContentCacheTag, serverOriginHeaders } from "@iorder/shared/server/publishing/cache-invalidation";
import { cache } from "react";
import { cookies, draftMode, headers } from "next/headers";

import { defaultLocale } from "@iorder/shared/server/translations/locales";

import { getLocale } from "./locale";
import { createRedirectLookupCache } from "./redirect-cache";

type SharedContent = {
  settings: {
    config: Awaited<ReturnType<typeof getPublishingConfigFromService>>;
    profile: Awaited<ReturnType<typeof getSiteProfileFromService>>;
    externalLinks: Awaited<ReturnType<typeof getExternalLinksFromService>>;
    footerConfig?: Awaited<ReturnType<typeof getFooterConfigFromService>>;
    consultPopup?: Awaited<ReturnType<typeof getConsultPopupFromService>>;
    catalogContent: Awaited<ReturnType<typeof getCatalogContentFromService>>;
    listingContent: Awaited<ReturnType<typeof getListingContentFromService>>;
    /** Khung website iOrder EV (/ev); Backend cũ chưa trả thì dùng mặc định. */
    /** Khung từng website nhánh (tên, logo, nút header, liên hệ); Backend cũ chưa trả thì dùng mặc định. */
    branchFrames?: Partial<Record<BranchSiteId, BranchSiteFrame>>;
    /** Trạng thái website nhánh (bật/tắt/đã xóa); Backend cũ chưa trả thì coi như đang bật. */
    branchSites?: Partial<BranchSiteStatusMap>;
    /** Website nhánh tạo ở CMS (nhánh có sẵn như iOrder EV nằm trong mã). */
    branchSiteList?: CustomBranchSiteInput[];
  };
  /** Ngôn ngữ website đang có (tiếng Việt và các ngôn ngữ đã có bản dịch); nút đổi ngôn ngữ chỉ hiện khi có từ hai ngôn ngữ. */
  i18n?: { defaultLocale: string; locales: string[] };
  /** Cấu hình tích hợp không bí mật do Backend quyết định (biến môi trường hoặc CMS). */
  integrations?: { umamiWebsiteId: string | null; /** Tên miền duy nhất được tính vào thống kê (ANALYTICS_HOSTNAME); null = mọi tên miền. */ umamiDomains?: string | null; /** Mã đo lường GA4 (GA_MEASUREMENT_ID); null = không gắn GA. */ gaMeasurementId?: string | null; /** Phải hỏi ý khách trước khi GA đặt cookie (GA_CONSENT_MODE khác "granted"). */ gaConsentRequired?: boolean };
  navigation: {
    header: Awaited<ReturnType<typeof getNavigationFromService>>;
    headerCta: Awaited<ReturnType<typeof getNavigationFromService>>;
    footer: Awaited<ReturnType<typeof getNavigationFromService>>;
    /** Hai menu riêng (đầu trang, chân trang) của từng website nhánh. */
    branches?: Partial<Record<BranchSiteId, { header: Awaited<ReturnType<typeof getNavigationFromService>>; footer: Awaited<ReturnType<typeof getNavigationFromService>> }>>;
  };
};
type PublicEquipment = Awaited<ReturnType<typeof getEquipmentFromService>>[number];
type PublishedPage = NonNullable<Awaited<ReturnType<typeof getPublishedPageFromService>>>;
type PublishedPageSummaries = Awaited<ReturnType<typeof getPublishedPageSummariesFromService>>;
type PublicTaxonomy = Awaited<ReturnType<typeof getTaxonomyFromService>>;
type PublicSupportDownloads = Awaited<ReturnType<typeof getEnabledSupportDownloadsFromService>>;
type PublicPartners = Awaited<ReturnType<typeof getPartnersFromService>>;
type PublicTestimonials = Awaited<ReturnType<typeof getTestimonialsFromService>>;
type PublicMedia = Awaited<ReturnType<typeof getMediaByIdFromService>>;

const backendUrl = (process.env.BACKEND_URL ?? "http://localhost:3002").replace(/\/$/, "");
const publicCacheOptions = { cache: "force-cache" as const, next: { revalidate: 60, tags: [publicContentCacheTag] } };
const backendOriginHeaders = () => serverOriginHeaders(process.env.PUBLISH_WEB_REVALIDATE_SECRET);
// Backend treo (DB mất kết nối…) không được giữ trang website tới hết timeout mặc định 5 phút của Node:
// nội dung chờ tối đa 10 giây rồi hiện trang lỗi; tra chuyển hướng (chạy ở mọi request) chỉ chờ 2 giây rồi bỏ qua.
const contentTimeoutMs = 10_000;
const redirectTimeoutMs = 2_000;

function reviveDates(value: unknown, key = ""): unknown {
  if (typeof value === "string" && /(?:At|Date)$/.test(key) && !Number.isNaN(Date.parse(value))) return new Date(value);
  if (Array.isArray(value)) return value.map((item) => reviveDates(item));
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([name, item]) => [name, reviveDates(item, name)]));
  return value;
}

const fetchPublicResource = cache(async (resource: string, encodedParams = "") => {
  const query = new URLSearchParams(encodedParams);
  query.set("resource", resource);
  // Bản nháp đang xem trước không bao giờ đi qua cache.
  const signal = AbortSignal.timeout(contentTimeoutMs);
  const response = await fetch(`${backendUrl}/api/v1/public/content?${query.toString()}`, query.has("preview")
    ? { cache: "no-store", headers: backendOriginHeaders(), signal }
    : { ...publicCacheOptions, headers: backendOriginHeaders(), signal });
  if (!response.ok) throw new Error("Không thể tải dữ liệu website từ Backend.");
  return reviveDates(await response.json() as unknown);
});

// Chế độ xem trước (Draft Mode + cookie token do /api/preview đặt): chỉ trang, bài viết và catalog nhận bản nháp.
export const previewCookieName = "iorder_preview";
const previewableResources = new Set(["page", "post", "offering", "equipment"]);
async function previewToken() {
  const builderToken = (await headers()).get("x-iorder-builder-preview");
  if (builderToken) return builderToken;
  if (!(await draftMode()).isEnabled) return undefined;
  return (await cookies()).get(previewCookieName)?.value;
}

async function publicResource<T>(resource: string, params: Record<string, string | undefined> = {}) {
  const query = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => { if (value) query.set(key, value); });
  if (previewableResources.has(resource)) {
    const token = await previewToken();
    if (token) query.set("preview", token);
  }
  // Ngôn ngữ khách chọn: Backend thay chữ tiếng Việt bằng bản dịch đã nhập trong CMS (câu chưa dịch giữ tiếng Việt). Địa chỉ gọi Backend khác nhau
  // theo ngôn ngữ nên cache cũng tách theo ngôn ngữ. Bản xem trước bản nháp luôn là tiếng Việt gốc.
  const locale = await getLocale();
  if (locale !== defaultLocale && !query.has("preview")) query.set("lang", locale);
  return fetchPublicResource(resource, query.toString()) as Promise<T>;
}

// Mỗi lần tải dữ liệu chung thì nạp lại danh sách website nhánh vào khuôn (branch-site-paths.ts), để đường dẫn trang/sản phẩm của nhánh vừa tạo
// ở CMS đúng ngay (trang /<mã>/…, không phải /pages/<mã>-…).
const getSharedContent = cache(async () => {
  const shared = await publicResource<SharedContent>("shared");
  if (shared.settings.branchSiteList) setBranchSites(shared.settings.branchSiteList);
  return shared;
});

export function getOfferingTypeFromCatalogPath(path: string) {
  return ({ software: "software", solutions: "solution" } as const)[path as "software" | "solutions"];
}
/**
 * Bản dịch chữ cố định của giao diện cho ngôn ngữ đang xem (chỉ khóa đã dịch). Tiếng Việt không cần gọi Backend; Backend lỗi thì trả rỗng
 * để website vẫn hiện (chữ cố định tự dùng tiếng Việt trong code) thay vì lỗi cả trang chỉ vì thiếu bản dịch.
 */
export async function getUiMessageOverrides(): Promise<Record<string, string>> {
  if ((await getLocale()) === defaultLocale) return {};
  try { return (await publicResource<{ messages?: Record<string, string> }>("messages")).messages ?? {}; } catch { return {}; }
}
/** Ngôn ngữ website đang có, tiếng Việt đứng đầu. */
export async function getSiteLocales() { return (await getSharedContent()).i18n?.locales ?? [defaultLocale]; }
export async function getUmamiDomains() { return (await getSharedContent()).integrations?.umamiDomains ?? null; }
export async function getGoogleAnalyticsConfig() { const integrations = (await getSharedContent()).integrations; return { measurementId: integrations?.gaMeasurementId ?? null, consentRequired: integrations?.gaConsentRequired !== false }; }
export async function getUmamiWebsiteId() { return (await getSharedContent()).integrations?.umamiWebsiteId ?? process.env.UMAMI_WEBSITE_ID?.trim() ?? null; }
export async function getPublishingConfig() { return (await getSharedContent()).settings.config; }
export async function getSiteProfile() { return (await getSharedContent()).settings.profile; }
export async function getExternalLinks() { return (await getSharedContent()).settings.externalLinks; }
export async function getFooterConfig() { return (await getSharedContent()).settings.footerConfig ?? defaultFooterConfig; }
/** Biểu mẫu tư vấn và quảng cáo đã lưu ở CMS (mỗi phần có dữ liệu và lịch riêng); chưa lưu gì thì null (website dùng `defaultConsultPopup`). */
export async function getConsultPopup() { return (await getSharedContent()).settings.consultPopup ?? null; }
export async function getCatalogContent() { return (await getSharedContent()).settings.catalogContent; }
export async function getListingContent() { return (await getSharedContent()).settings.listingContent; }
export async function getNavigation(location: "header" | "header_cta" | "footer" = "header") {
  const navigation = (await getSharedContent()).navigation;
  return ({ header: navigation.header, header_cta: navigation.headerCta, footer: navigation.footer })[location];
}
/** Menu đầu trang hoặc chân trang riêng của một website nhánh. */
export async function getBranchNavigation(id: BranchSiteId, part: "header" | "footer") { return (await getSharedContent()).navigation.branches?.[id]?.[part] ?? null; }
export async function getBranchSiteFrame(id: BranchSiteId): Promise<BranchSiteFrame> {
  const shared = await getSharedContent();
  return shared.settings.branchFrames?.[id] ?? defaultBranchSiteFrame(findBranchSite(id) ?? { name: id });
}
/** Website nhánh theo mã (sau khi nạp danh sách mới nhất); không có thì undefined. */
export async function getBranchSite(id: string): Promise<BranchSite | undefined> {
  await getSharedContent();
  return findBranchSite(id);
}
/** Mọi website nhánh đang biết (sau khi nạp danh sách mới nhất), cho proxy chọn route nhánh. */
export async function getBranchSiteList() {
  await getSharedContent();
  return listBranchSites();
}
export async function getBranchSiteStatus(id: BranchSiteId) { return branchSiteStatusOf((await getSharedContent()).settings.branchSites, id); }
// Trang hệ thống: kèm cờ "đã tồn tại" để phân biệt trang bị ẩn với trang chưa tạo.
export async function getPublishedPageState(slug: string) { const result = await publicResource<{ page: PublishedPage | null; systemPageExists?: boolean }>("page", { slug }); return { page: result.page ?? undefined, exists: Boolean(result.page || result.systemPageExists) }; }
export async function getPublishedPage(slug: string) { return (await publicResource<{ page: PublishedPage | null }>("page", { slug })).page ?? undefined; }
export async function getPublishedPageSummaries() { return (await publicResource<{ pages: PublishedPageSummaries }>("page-summaries")).pages; }
export async function getPublishedPostSummaries(type?: PublicPostType): Promise<PublicPostSummary[]> { return (await publicResource<{ posts: PublicPostSummary[] }>("post-summaries", { postType: type })).posts; }
export async function getPublishedPostBySlug(slug: string): Promise<PublicPostDetail | undefined> { return (await publicResource<{ post: PublicPostDetail | null }>("post", { slug })).post ?? undefined; }
export async function getPublishedPostsByTaxonomy(kind: "category" | "tag", slug: string): Promise<PublicPostSummary[]> { return (await publicResource<{ posts: PublicPostSummary[] }>("post-taxonomy", { taxonomyKind: kind, slug })).posts; }
export async function findCategoryBySlug(slug: string) { return (await getTaxonomy()).categories.find((category) => category.slug === slug); }
export async function findTagBySlug(slug: string) { return (await getTaxonomy()).tags.find((tag) => tag.slug === slug); }
// Trang tác giả: null khi chưa bật trang, không có tác giả hoặc chưa có bài đang hiển thị.
export async function getPublishedAuthorPage(slug: string) { return (await publicResource<{ result: { author: PublicAuthor; posts: PublicPostSummary[] } | null }>("author", { slug })).result ?? undefined; }
export async function getPublishedAuthorSummaries() { return (await publicResource<{ authors: Array<{ slug: string; name: string; updatedAt: Date; postCount: number }> }>("author-summaries")).authors; }
export async function getTaxonomy() { return (await publicResource<{ taxonomy: PublicTaxonomy }>("taxonomy")).taxonomy; }
export async function getPublishedOfferingSummaries(type: string): Promise<PublicOfferingSummary[]> { return (await publicResource<{ offerings: PublicOfferingSummary[] }>("offering-summaries", { offeringType: type })).offerings; }
export async function getPublishedOfferingBySlug(type: string, slug: string): Promise<PublicOfferingDetail | undefined> { return (await publicResource<{ offering: PublicOfferingDetail | null }>("offering", { offeringType: type, slug })).offering ?? undefined; }
export async function getEquipment(_publicOnly = false): Promise<PublicEquipment[]> { void _publicOnly; return (await publicResource<{ equipment: PublicEquipment[] }>("equipment")).equipment; }
export async function getEnabledSupportDownloads(): Promise<PublicSupportDownloads> { return (await publicResource<{ downloads: PublicSupportDownloads }>("downloads")).downloads; }
export async function getPartners(_enabledOnly = false): Promise<PublicPartners> { void _enabledOnly; return (await publicResource<{ partners: PublicPartners }>("partners")).partners; }
export async function getTestimonials(_enabledOnly = false): Promise<PublicTestimonials> { void _enabledOnly; return (await publicResource<{ testimonials: PublicTestimonials }>("testimonials")).testimonials; }
// Logo/OG image are decorative: a failed lookup renders the page without them.
export async function getMediaById(id: string) {
  try {
    const response = await fetch(`${backendUrl}/api/v1/public/media/${encodeURIComponent(id)}`, { ...publicCacheOptions, headers: backendOriginHeaders(), signal: AbortSignal.timeout(contentTimeoutMs) });
    if (!response.ok) return null;
    return (await response.json() as { asset: PublicMedia }).asset;
  } catch {
    return null;
  }
}
type EnabledRedirect = { destinationPath: string; statusCode: 301 | 308 } | null;
async function fetchEnabledRedirect(path: string): Promise<EnabledRedirect> {
  const response = await fetch(`${backendUrl}/api/v1/public/redirect?path=${encodeURIComponent(path)}`, { ...publicCacheOptions, headers: backendOriginHeaders(), signal: AbortSignal.timeout(redirectTimeoutMs) });
  if (!response.ok) return null;
  return (await response.json()).redirect;
}
// Proxy chạy ở mọi lượt xem trang mà không dùng được bộ đệm dữ liệu của Next, nên kết quả tra chuyển hướng được giữ trong bộ nhớ (xem redirect-cache.ts).
// Proxy và route /api/internal/revalidate được đóng gói riêng, không dùng chung biến module; globalThis thì chung một tiến trình.
const redirectCacheKey = Symbol.for("iorder.website.redirectCache");
function redirectCache() {
  const store = globalThis as unknown as Record<symbol, ReturnType<typeof createRedirectLookupCache<EnabledRedirect>> | undefined>;
  return (store[redirectCacheKey] ??= createRedirectLookupCache<EnabledRedirect>({ load: fetchEnabledRedirect }));
}
export function getEnabledRedirect(path: string): Promise<EnabledRedirect> { return redirectCache().lookup(path); }
/** Gọi khi CMS báo nội dung đổi để chuyển hướng vừa lưu có hiệu lực ngay thay vì chờ hết thời hạn bộ đệm. */
export function clearRedirectCache() { redirectCache().clear(); }
