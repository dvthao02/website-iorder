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
import { getExternalLinks } from "@iorder/shared/server/settings/external-links.service";
import { getFooterConfig } from "@iorder/shared/server/settings/footer-config.service";
import { getListingContent } from "@iorder/shared/server/settings/listing-content.service";
import { getPublishingConfig } from "@iorder/shared/server/settings/publishing.service";
import { getCmsSecret } from "@iorder/shared/server/secrets/secrets";
import { getSiteProfile } from "@iorder/shared/server/settings/profile.service";
import { getEnabledSupportDownloads } from "@iorder/shared/server/support/support-downloads.service";
import { getPartners, getTestimonials } from "@iorder/shared/server/supporting/supporting.service";
import { getTaxonomy } from "@iorder/shared/server/taxonomy/taxonomy.service";
import { logger } from "@iorder/shared/server/shared/logger";
import { verifyPreviewToken } from "@iorder/shared/server/publishing/preview-token";
import { defaultLocale } from "@iorder/shared/server/translations/locales";
import { getSiteLocales, getUiMessages, localizeContent } from "@iorder/shared/server/translations/translations.service";
import { builderPreviewPublicContent, readBuilderPreview } from "@iorder/shared/server/publishing/builder-preview.service";

export const runtime = "nodejs";

const resourceSchema = z.enum([
  "shared", "page", "page-summaries", "post", "post-summaries", "post-taxonomy",
  "taxonomy", "offering", "offering-summaries", "equipment", "downloads", "partners", "testimonials", "author", "author-summaries", "messages",
]);
const offeringTypeSchema = z.enum(["software", "solution"]);
const postTypeSchema = z.enum(["announcement", "case_study", "guide", "news", "promotion"]);

function invalidRequest(message: string) {
  return NextResponse.json({ error: { code: "INVALID_INPUT", message } }, { status: 400 });
}

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const resource = resourceSchema.safeParse(query.get("resource") ?? "shared");
  if (!resource.success) return invalidRequest("Loại nội dung public không hợp lệ.");

  const slug = query.get("slug")?.trim();
  const postType = query.get("postType") ? postTypeSchema.safeParse(query.get("postType")) : undefined;
  const offeringType = query.get("offeringType") ? offeringTypeSchema.safeParse(query.get("offeringType")) : undefined;
  if (postType && !postType.success) return invalidRequest("Loại bài viết không hợp lệ.");
  if (offeringType && !offeringType.success) return invalidRequest("Loại catalog không hợp lệ.");
  // Xem trước bản nháp: token hợp lệ chỉ mở đúng một nội dung (loại + id); phản hồi không được cache.
  const preview = verifyPreviewToken(query.get("preview"));
  const previewId = (kind: "post" | "page" | "offering") => preview?.kind === kind ? preview.id : undefined;
  // Ngôn ngữ website xin (?lang=en): bản dịch đã nhập trong CMS thay chữ tiếng Việt trước khi trả đi, câu chưa dịch giữ tiếng Việt. Xem trước bản nháp luôn là bản gốc.
  const lang = query.get("lang");
  const json = async (body: unknown) => NextResponse.json(await localizeContent(body, preview ? null : lang));
  const respond = (body: unknown) => preview ? NextResponse.json(body, { headers: { "cache-control": "private, no-store" } }) : json(body);

  try {
    if (preview?.kind === "builder" && (resource.data === "page" || resource.data === "offering" || resource.data === "equipment" || resource.data === "post")) {
      const live = await readBuilderPreview(query.get("preview"));
      if (!live) return NextResponse.json({ error: { code: "INVALID_PREVIEW", message: "Bản xem trước đã hết hạn." } }, { status: 404, headers: { "cache-control": "private, no-store" } });
      if (live.document.kind === resource.data && (resource.data === "equipment" || live.document.values.slug === slug) && (live.document.kind !== "offering" || live.document.values.type === offeringType?.data)) return respond(await builderPreviewPublicContent(live));
    }
    switch (resource.data) {
      case "shared": {
        const [config, profile, externalLinks, footerConfig, consultPopup, catalogContent, listingContent, header, headerCta, footer] = await Promise.all([
          getPublishingConfig(), getSiteProfile(), getExternalLinks(), getFooterConfig(), getConsultPopup(), getCatalogContent(), getListingContent(),
          getNavigation("header"), getNavigation("header_cta"), getNavigation("footer"),
        ]);
        // Mã website Umami (không bí mật) để website gắn thẻ theo dõi: biến môi trường thắng, không có thì lấy mã Super Admin nhập ở CMS.
        const umamiId = process.env.UMAMI_WEBSITE_ID?.trim() || await getCmsSecret("umami_website_id").catch(() => undefined);
        return json({ settings: { config, profile, externalLinks, footerConfig, consultPopup, catalogContent, listingContent }, navigation: { header, headerCta, footer }, i18n: { defaultLocale, locales: await getSiteLocales() }, integrations: { umamiWebsiteId: umamiId && /^[0-9a-f-]{36}$/i.test(umamiId) ? umamiId : null } });
      }
      case "page":
        if (!slug) return invalidRequest("Cần slug trang.");
        {
          const page = (previewId("page") ? await getPublishedPage(slug, previewId("page")) : undefined) ?? await getPublishedPage(slug) ?? null;
          // Chỉ báo "đã tồn tại nhưng chưa xuất bản" cho slug hệ thống (đã công khai trong code), không dò slug tùy ý.
          return respond({ page, systemPageExists: page ? true : await systemPageExists(slug) });
        }
      // Bản dịch chữ cố định của giao diện website (nút, nhãn…): chỉ các khóa đã dịch; chưa có thì website dùng tiếng Việt trong code.
      case "messages":
        return NextResponse.json({ messages: await getUiMessages(lang) });
      case "page-summaries":
        return json({ pages: await getPublishedPageSummaries() });
      case "post":
        if (!slug) return invalidRequest("Cần slug bài viết.");
        return respond({ post: (previewId("post") ? await getPublishedPostBySlug(slug, previewId("post")) : undefined) ?? await getPublishedPostBySlug(slug) ?? null });
      case "post-summaries":
        return json({ posts: await getPublishedPostSummaries(postType?.data) });
      case "post-taxonomy": {
        if (!slug) return invalidRequest("Cần slug phân loại bài viết.");
        const kind = z.enum(["category", "tag"]).safeParse(query.get("taxonomyKind"));
        if (!kind.success) return invalidRequest("Loại phân loại bài viết không hợp lệ.");
        return json({ posts: await getPublishedPostsByTaxonomy(kind.data, slug) });
      }
      case "taxonomy":
        return json({ taxonomy: await getTaxonomy() });
      // Trang tác giả: chỉ tác giả đã bật trang và có bài đang hiển thị (không thì null → website trả 404).
      case "author":
        if (!slug) return invalidRequest("Cần slug tác giả.");
        return json({ result: await getPublishedAuthorPage(slug) });
      case "author-summaries":
        return json({ authors: await getPublishedAuthorSummaries() });
      case "offering":
        if (!slug || !offeringType?.success) return invalidRequest("Cần loại và slug nội dung catalog.");
        return respond({ offering: (previewId("offering") ? await getPublishedOfferingBySlug(offeringType.data, slug, previewId("offering")) : undefined) ?? await getPublishedOfferingBySlug(offeringType.data, slug) ?? null });
      case "offering-summaries":
        if (!offeringType?.success) return invalidRequest("Cần loại nội dung catalog.");
        return json({ offerings: await getPublishedOfferingSummaries(offeringType.data) });
      case "equipment":
        return json({ equipment: await getEquipment(true) });
      case "downloads":
        return json({ downloads: await getEnabledSupportDownloads() });
      case "partners":
        return json({ partners: await getPartners(true) });
      case "testimonials":
        return json({ testimonials: await getTestimonials(true) });
    }
  } catch (error) {
    logger.error("Đọc nội dung public thất bại.", { request, resource: resource.data, error });
    return NextResponse.json({ error: { code: "INTERNAL_ERROR", message: "Không thể tải nội dung website lúc này." } }, { status: 500 });
  }
}
