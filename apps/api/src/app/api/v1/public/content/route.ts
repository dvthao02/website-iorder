import { NextResponse } from "next/server";
import { z } from "zod";

import { getPublishedAuthorPage, getPublishedAuthorSummaries } from "@iorder/shared/server/authors/authors.service";
import { getEquipment } from "@iorder/shared/server/equipment/equipment.service";
import { getNavigation } from "@iorder/shared/server/navigation/navigation.service";
import { getPublishedOfferingBySlug, getPublishedOfferingSummaries } from "@iorder/shared/server/offerings/offerings.service";
import { getPublishedPage, getPublishedPageSummaries, systemPageExists } from "@iorder/shared/server/pages/pages.service";
import { getPublishedPostBySlug, getPublishedPostsByTaxonomy, getPublishedPostSummaries } from "@iorder/shared/server/posts/posts.service";
import { getCatalogContent } from "@iorder/shared/server/settings/catalog-content.service";
import { getConsultPopup } from "@iorder/shared/server/settings/consult-popup.service";
import { getBranchSiteFrames } from "@iorder/shared/server/settings/branch-site-frame.service";
import { listBranchSites } from "@iorder/shared/server/shared/branch-site-paths";
import { isInactiveBranchPage, withoutInactiveBranchEquipment, withoutInactiveBranchPages } from "@iorder/shared/server/settings/branch-sites.contract";
import { ensureBranchSiteRegistry, getBranchSiteRegistry, getBranchSiteStatuses } from "@iorder/shared/server/settings/branch-sites.service";
import { getExternalLinks } from "@iorder/shared/server/settings/external-links.service";
import { getFooterConfig } from "@iorder/shared/server/settings/footer-config.service";
import { getListingContent } from "@iorder/shared/server/settings/listing-content.service";
import { getPublishingConfig } from "@iorder/shared/server/settings/publishing.service";
import { getTrackedHostname } from "@iorder/shared/server/analytics/tracked-hostname";
import { getCmsSecret } from "@iorder/shared/server/secrets/secrets";
import { getSiteProfile } from "@iorder/shared/server/settings/profile.service";
import { getEnabledSupportDownloads } from "@iorder/shared/server/support/support-downloads.service";
import { getPartners, getTestimonials } from "@iorder/shared/server/supporting/supporting.service";
import { getTaxonomy } from "@iorder/shared/server/taxonomy/taxonomy.service";
import { logger } from "@iorder/shared/server/shared/logger";
import { verifyPreviewToken, type PreviewKind } from "@iorder/shared/server/publishing/preview-token";
import { defaultLocale } from "@iorder/shared/server/translations/locales";
import { getSiteLocales, getUiMessages, localizeContent } from "@iorder/shared/server/translations/translations.service";
import { builderPreviewPublicContent, readBuilderPreview } from "@iorder/shared/server/publishing/builder-preview.service";

import { parsePublicContentQuery, preferPreview, type PublicContentQuery, type PublicContentResource } from "@/lib/public-content";

export const runtime = "nodejs";

type Context = PublicContentQuery & {
  params: URLSearchParams;
  preview: ReturnType<typeof verifyPreviewToken>;
  /** Id nội dung của token xem trước, chỉ khi token thuộc đúng loại nội dung này. */
  previewId: (kind: Exclude<PreviewKind, "builder">) => string | undefined;
  /** Trả nội dung công khai: bản dịch (?lang=) thay chữ tiếng Việt trước khi trả đi. */
  json: (body: unknown) => Promise<Response>;
  /** Như `json` nhưng khi đang xem trước bản nháp thì trả bản gốc và không cache. */
  respond: (body: unknown) => Response | Promise<Response>;
};
type Handler = (context: Context) => Response | Promise<Response>;

function invalidRequest(message: string) {
  return NextResponse.json({ error: { code: "INVALID_INPUT", message } }, { status: 400 });
}

/** Loại nội dung cần có slug: thiếu thì báo lỗi 400 với `message`. */
function withSlug(message: string, handler: (context: Context, slug: string) => Response | Promise<Response>): Handler {
  return (context) => context.slug ? handler(context, context.slug) : invalidRequest(message);
}

async function readShared({ json }: Context) {
  // Danh sách nhánh (kể cả nhánh tạo ở CMS) đọc trước: menu và khung của từng nhánh theo danh sách này; website nạp lại khuôn từ `branchSiteList`.
  const registry = await getBranchSiteRegistry();
  const branchSites = registry.statuses;
  const branchSiteList = registry.custom;
  const [config, profile, externalLinks, footerConfig, consultPopup, catalogContent, listingContent, branchFrames, header, headerCta, footer, branchMenus] = await Promise.all([
    getPublishingConfig(), getSiteProfile(), getExternalLinks(), getFooterConfig(), getConsultPopup(), getCatalogContent(), getListingContent(), getBranchSiteFrames(),
    getNavigation("header"), getNavigation("header_cta"), getNavigation("footer"),
    // Hai menu riêng (đầu trang, chân trang) của từng website nhánh.
    Promise.all(listBranchSites().map(async (site) => [site.id, { header: await getNavigation(site.menus.header), footer: await getNavigation(site.menus.footer) }] as const)).then(Object.fromEntries),
  ]);
  // Mã website Umami (không bí mật) để website gắn thẻ theo dõi: biến môi trường thắng, không có thì lấy mã Super Admin nhập ở CMS.
  const umamiId = process.env.UMAMI_WEBSITE_ID?.trim() || await getCmsSecret("umami_website_id").catch(() => undefined);
  return json({ settings: { config, profile, externalLinks, footerConfig, consultPopup, catalogContent, listingContent, branchFrames, branchSites, branchSiteList }, navigation: { header, headerCta, footer, branches: branchMenus }, i18n: { defaultLocale, locales: await getSiteLocales() }, integrations: { umamiDomains: getTrackedHostname(), umamiWebsiteId: umamiId && /^[0-9a-f-]{36}$/i.test(umamiId) ? umamiId : null, ...googleAnalyticsConfig() } });
}

// Google Analytics 4 theo môi trường: GA_MEASUREMENT_ID (G-XXXXXXX, không bí mật) chỉ đặt ở môi trường production để local/thử nghiệm không gửi số liệu.
// GA_CONSENT_MODE=granted bỏ thanh hỏi ý khách (chỉ dùng khi pháp chế đã chấp nhận); mặc định hỏi trước, chưa đồng ý thì GA không đặt cookie.
function googleAnalyticsConfig() {
  const id = process.env.GA_MEASUREMENT_ID?.trim().toUpperCase();
  return { gaMeasurementId: id && /^G-[A-Z0-9]{4,16}$/.test(id) ? id : null, gaConsentRequired: process.env.GA_CONSENT_MODE?.trim().toLowerCase() !== "granted" };
}

// Mỗi loại nội dung một hàm xử lý nhỏ; thêm loại mới thì thêm vào `resourceSchema` (lib/public-content.ts) và một dòng ở đây (TypeScript báo thiếu).
const handlers: Record<PublicContentResource, Handler> = {
  shared: readShared,
  // Bản dịch chữ cố định của giao diện website (nút, nhãn…): chỉ các khóa đã dịch; chưa có thì website dùng tiếng Việt trong code.
  messages: async ({ lang }) => NextResponse.json({ messages: await getUiMessages(lang) }),
  page: withSlug("Cần slug trang.", async ({ previewId, respond }, slug) => {
    const previewing = previewId("page");
    // Trang của website nhánh đang tắt/đã xóa không trả cho khách; xem trước bản nháp (người vận hành) vẫn được.
    if (!previewing && isInactiveBranchPage(slug, await getBranchSiteStatuses())) return respond({ page: null, systemPageExists: false });
    const page = await preferPreview(previewing, (id) => getPublishedPage(slug, id));
    // Chỉ báo "đã tồn tại nhưng chưa xuất bản" cho slug hệ thống (đã công khai trong code), không dò slug tùy ý.
    return respond({ page, systemPageExists: page ? true : await systemPageExists(slug) });
  }),
  // Website nhánh đang tắt/đã xóa: bỏ trang và sản phẩm của nhánh khỏi danh sách (sitemap, llms.txt, khối danh sách trên website).
  "page-summaries": async ({ json }) => {
    const [pages, branchSites] = await Promise.all([getPublishedPageSummaries(), getBranchSiteStatuses()]);
    return json({ pages: withoutInactiveBranchPages(pages, branchSites) });
  },
  post: withSlug("Cần slug bài viết.", async ({ previewId, respond }, slug) => respond({ post: await preferPreview(previewId("post"), (id) => getPublishedPostBySlug(slug, id)) })),
  "post-summaries": async ({ json, postType }) => json({ posts: await getPublishedPostSummaries(postType) }),
  "post-taxonomy": withSlug("Cần slug phân loại bài viết.", async ({ json, params }, slug) => {
    const kind = z.enum(["category", "tag"]).safeParse(params.get("taxonomyKind"));
    if (!kind.success) return invalidRequest("Loại phân loại bài viết không hợp lệ.");
    return json({ posts: await getPublishedPostsByTaxonomy(kind.data, slug) });
  }),
  taxonomy: async ({ json }) => json({ taxonomy: await getTaxonomy() }),
  // Trang tác giả: chỉ tác giả đã bật trang và có bài đang hiển thị (không thì null → website trả 404).
  author: withSlug("Cần slug tác giả.", async ({ json }, slug) => json({ result: await getPublishedAuthorPage(slug) })),
  "author-summaries": async ({ json }) => json({ authors: await getPublishedAuthorSummaries() }),
  offering: async ({ previewId, respond, slug, offeringType }) => {
    if (!slug || !offeringType) return invalidRequest("Cần loại và slug nội dung catalog.");
    return respond({ offering: await preferPreview(previewId("offering"), (id) => getPublishedOfferingBySlug(offeringType, slug, id)) });
  },
  "offering-summaries": async ({ json, offeringType }) => offeringType
    ? json({ offerings: await getPublishedOfferingSummaries(offeringType) })
    : invalidRequest("Cần loại nội dung catalog."),
  equipment: async ({ json }) => {
    const [equipment, branchSites] = await Promise.all([getEquipment(true), getBranchSiteStatuses()]);
    return json({ equipment: withoutInactiveBranchEquipment(equipment, branchSites) });
  },
  downloads: async ({ json }) => json({ downloads: await getEnabledSupportDownloads() }),
  partners: async ({ json }) => json({ partners: await getPartners(true) }),
  testimonials: async ({ json }) => json({ testimonials: await getTestimonials(true) }),
};

const builderResources: ReadonlySet<PublicContentResource> = new Set(["page", "offering", "equipment", "post"]);

/**
 * Xem trước trong trình dựng (token loại "builder"): trả nội dung đang soạn thay cho bản đã lưu khi đúng loại, slug (và loại catalog) đang xin.
 * Trả undefined khi không phải xem trước trình dựng hoặc không khớp, để chạy tiếp hàm xử lý thường.
 */
async function builderPreviewResponse(context: Context) {
  const { resource, slug, offeringType } = context;
  if (context.preview?.kind !== "builder" || !builderResources.has(resource)) return undefined;
  const live = await readBuilderPreview(context.previewToken);
  if (!live) return NextResponse.json({ error: { code: "INVALID_PREVIEW", message: "Bản xem trước đã hết hạn." } }, { status: 404, headers: { "cache-control": "private, no-store" } });
  const matches = live.document.kind === resource && (resource === "equipment" || live.document.values.slug === slug) && (live.document.kind !== "offering" || live.document.values.type === offeringType);
  return matches ? context.respond(await builderPreviewPublicContent(live)) : undefined;
}

function createContext(query: PublicContentQuery, params: URLSearchParams): Context {
  // Xem trước bản nháp: token hợp lệ chỉ mở đúng một nội dung (loại + id); phản hồi không được cache.
  const preview = verifyPreviewToken(query.previewToken);
  // Ngôn ngữ website xin (?lang=en): bản dịch đã nhập trong CMS thay chữ tiếng Việt trước khi trả đi, câu chưa dịch giữ tiếng Việt. Xem trước bản nháp luôn là bản gốc.
  const json = async (body: unknown) => NextResponse.json(await localizeContent(body, preview ? null : query.lang));
  return {
    ...query,
    params,
    preview,
    previewId: (kind) => preview?.kind === kind ? preview.id : undefined,
    json,
    respond: (body) => preview ? NextResponse.json(body, { headers: { "cache-control": "private, no-store" } }) : json(body),
  };
}

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const parsed = parsePublicContentQuery(params);
  if (!parsed.ok) return invalidRequest(parsed.message);

  const context = createContext(parsed.query, params);
  try {
    // Đường dẫn trang/sản phẩm của website nhánh tạo ở CMS cần danh sách nhánh mới nhất.
    await ensureBranchSiteRegistry();
    return await builderPreviewResponse(context) ?? await handlers[context.resource](context);
  } catch (error) {
    logger.error("Đọc nội dung public thất bại.", { request, resource: context.resource, error });
    return NextResponse.json({ error: { code: "INTERNAL_ERROR", message: "Không thể tải nội dung website lúc này." } }, { status: 500 });
  }
}
