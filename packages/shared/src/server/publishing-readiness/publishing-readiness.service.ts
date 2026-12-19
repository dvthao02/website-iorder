import { and, count, eq, inArray, isNull, or } from "drizzle-orm";

import { getDb } from "@iorder/shared/db/client";
import { imageMediaTypes } from "@iorder/shared/server/media/media-types";
import { equipmentGroups, mediaAssets, offerings, pages, partners, posts, salesEquipment, supportDownloads, testimonials } from "@iorder/shared/db/schema";
import { getNavigation } from "@iorder/shared/server/navigation/navigation.service";
import { getSiteProfile } from "@iorder/shared/server/settings/profile.service";
import { getPublishingConfig } from "@iorder/shared/server/settings/publishing.service";
import { getExternalLinks } from "@iorder/shared/server/settings/external-links.service";
import { hasCmsPermission, type CmsActor, type CmsPermissionCode } from "@iorder/shared/server/auth/permissions";

type ReadinessStatus = "ready" | "attention";

export type PublishingReadinessItem = {
  id: string;
  label: string;
  detail: string;
  href: string;
  status: ReadinessStatus;
};

async function publishedCount(table: typeof pages | typeof offerings | typeof posts | typeof salesEquipment) {
  const [result] = await getDb().select({ total: count() }).from(table).where(and(eq(table.status, "published"), isNull(table.deletedAt)));
  return result?.total ?? 0;
}

async function publishedOfferingCount(type: "software" | "solution") {
  const [result] = await getDb()
    .select({ total: count() })
    .from(offerings)
    .where(and(eq(offerings.status, "published"), eq(offerings.type, type), isNull(offerings.deletedAt)));
  return result?.total ?? 0;
}

async function enabledCount(table: typeof equipmentGroups | typeof partners | typeof testimonials | typeof supportDownloads) {
  const [result] = await getDb().select({ total: count() }).from(table).where(and(eq(table.isEnabled, true), isNull(table.deletedAt)));
  return result?.total ?? 0;
}

// Cùng điều kiện với bộ lọc "Ảnh thiếu mô tả" của thư viện media.
async function imagesMissingAltCount() {
  const [result] = await getDb().select({ total: count() }).from(mediaAssets).where(and(
    isNull(mediaAssets.deletedAt),
    inArray(mediaAssets.mimeType, [...imageMediaTypes]),
    or(isNull(mediaAssets.altText), eq(mediaAssets.altText, "")),
  ));
  return result?.total ?? 0;
}

// Mục kiểm tra nào cũng dẫn tới một màn CMS; chỉ trả mục người xem mở được.
const itemPermissions: Record<string, CmsPermissionCode> = {
  "site-url": "settings.view",
  indexing: "settings.view",
  profile: "settings.view",
  "external-links": "settings.view",
  navigation: "navigation.view",
  pages: "pages.view",
  products: "offerings.view",
  solutions: "offerings.view",
  posts: "posts.view",
  equipment: "equipment.view",
  supporting: "supporting.view",
  downloads: "support_downloads.view",
  "media-alt": "media.view",
};

type Can = (permission: CmsPermissionCode) => boolean;
type ReadinessData = Awaited<ReturnType<typeof loadReadinessData>>;

// Chỉ đọc dữ liệu người xem có quyền; phần không có quyền dùng giá trị rỗng (mục tương ứng cũng bị lọc khỏi kết quả).
async function loadReadinessData(can: Can) {
  const when = <T>(permission: CmsPermissionCode, query: () => Promise<T>, fallback: T) => can(permission) ? query() : Promise.resolve(fallback);
  const [config, profile, externalLinks, header, footer, publishedPages, publishedProducts, publishedSolutions, publishedPosts, equipment, equipmentGroupsCount, partnerCount, testimonialCount, downloadCount, missingAltCount] = await Promise.all([
    when("settings.view", () => getPublishingConfig(), null),
    when("settings.view", () => getSiteProfile(), null),
    when("settings.view", () => getExternalLinks(), null),
    when("navigation.view", () => getNavigation("header"), null),
    when("navigation.view", () => getNavigation("footer"), null),
    when("pages.view", () => publishedCount(pages), 0),
    when("offerings.view", () => publishedOfferingCount("software"), 0),
    when("offerings.view", () => publishedOfferingCount("solution"), 0),
    when("posts.view", () => publishedCount(posts), 0),
    when("equipment.view", () => publishedCount(salesEquipment), 0),
    when("equipment.view", () => enabledCount(equipmentGroups), 0),
    when("supporting.view", () => enabledCount(partners), 0),
    when("supporting.view", () => enabledCount(testimonials), 0),
    when("support_downloads.view", () => enabledCount(supportDownloads), 0),
    when("media.view", () => imagesMissingAltCount(), 0),
  ]);
  return { config, profile, externalLinks, header, footer, publishedPages, publishedProducts, publishedSolutions, publishedPosts, equipment, equipmentGroupsCount, partnerCount, testimonialCount, downloadCount, missingAltCount };
}

const readyWhen = (ok: unknown): ReadinessStatus => ok ? "ready" : "attention";

function siteItems({ config }: ReadinessData): PublishingReadinessItem[] {
  return [
    { id: "site-url", label: "Tên miền website", detail: config?.siteUrl ? `Đã cấu hình: ${config.siteUrl}` : "Chưa cấu hình URL chính thức; sitemap và canonical chưa thể xuất bản.", href: "/admin/seo", status: readyWhen(config?.siteUrl) },
    { id: "indexing", label: "Cho phép lập chỉ mục", detail: config?.allowSearchIndexing ? "Robot tìm kiếm được phép lập chỉ mục." : "Đang tắt lập chỉ mục; phù hợp development nhưng cần bật khi website chính thức sẵn sàng.", href: "/admin/seo", status: readyWhen(config?.allowSearchIndexing) },
  ];
}

function profileItem({ profile }: ReadinessData): PublishingReadinessItem {
  const hasContact = Boolean(profile?.hotline || profile?.supportEmail || profile?.salesEmail);
  const detail = profile?.companyName ? `${profile.companyName}${hasContact ? " đã có kênh liên hệ." : "Chưa có số điện thoại hoặc email liên hệ."}` : "Chưa điền thông tin website.";
  return { id: "profile", label: "Thông tin website", detail, href: "/admin/company-profile", status: readyWhen(profile?.companyName && hasContact) };
}

function externalLinksItem({ externalLinks }: ReadinessData): PublishingReadinessItem {
  const shown = externalLinks ? Object.values(externalLinks).filter(Boolean).length : 0;
  return { id: "external-links", label: "Liên kết ngoài", detail: `${shown} liên kết đang hiển thị ở chân trang.`, href: "/admin/external-links", status: readyWhen(shown > 0) };
}

function navigationItem({ header, footer }: ReadinessData): PublishingReadinessItem {
  const headerCount = header?.filter(item => item.isEnabled).length ?? 0;
  const footerCount = footer?.filter(item => item.isEnabled).length ?? 0;
  return { id: "navigation", label: "Giao diện & điều hướng", detail: `Menu đầu trang: ${headerCount} mục; chân trang: ${footerCount} mục.`, href: "/admin/website/navigation", status: readyWhen(headerCount > 0 && footerCount > 0) };
}

function contentItems(data: ReadinessData): PublishingReadinessItem[] {
  return [
    { id: "pages", label: "Trang nội dung", detail: `${data.publishedPages} trang đã xuất bản.`, href: "/admin/pages", status: readyWhen(data.publishedPages > 0) },
    { id: "products", label: "Phần mềm", detail: `${data.publishedProducts} phần mềm đã xuất bản.`, href: "/admin/products?type=software", status: readyWhen(data.publishedProducts > 0) },
    { id: "solutions", label: "Giải pháp", detail: `${data.publishedSolutions} giải pháp đã xuất bản.`, href: "/admin/products?type=solution", status: readyWhen(data.publishedSolutions > 0) },
    { id: "posts", label: "Tin tức và hướng dẫn", detail: `${data.publishedPosts} bài viết đã xuất bản.`, href: "/admin/news", status: readyWhen(data.publishedPosts > 0) },
    { id: "equipment", label: "Thiết bị", detail: `${data.equipmentGroupsCount} nhóm và ${data.equipment} thiết bị đang hiển thị.`, href: "/admin/equipment", status: readyWhen(data.equipmentGroupsCount > 0 && data.equipment > 0) },
    { id: "supporting", label: "Đối tác và đánh giá", detail: `${data.partnerCount} đối tác, ${data.testimonialCount} đánh giá đang hiển thị.`, href: "/admin/partners", status: readyWhen(data.testimonialCount > 0) },
    { id: "downloads", label: "Tệp cài đặt", detail: `${data.downloadCount} tệp hỗ trợ đang hiển thị.`, href: "/admin/resources", status: readyWhen(data.downloadCount > 0) },
  ];
}

function mediaAltItem({ missingAltCount }: ReadinessData): PublishingReadinessItem {
  return { id: "media-alt", label: "Mô tả ảnh (alt)", detail: missingAltCount === 0 ? "Mọi ảnh trong thư viện đều có mô tả thay thế." : `${missingAltCount} ảnh chưa có mô tả thay thế; công cụ tìm kiếm và người dùng đọc màn hình sẽ không hiểu nội dung ảnh.`, href: "/admin/media?type=missing_alt", status: readyWhen(missingAltCount === 0) };
}

export async function getPublishingReadiness(actor: CmsActor): Promise<PublishingReadinessItem[]> {
  const can = (permission: CmsPermissionCode) => hasCmsPermission(actor, permission);
  const data = await loadReadinessData(can);
  const items = [...siteItems(data), profileItem(data), externalLinksItem(data), navigationItem(data), ...contentItems(data), mediaAltItem(data)];
  return items.filter((item) => can(itemPermissions[item.id] ?? "settings.view"));
}
