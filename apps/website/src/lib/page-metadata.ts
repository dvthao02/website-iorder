import type { Metadata, ResolvingMetadata } from "next";
import { draftMode, headers } from "next/headers";
import { contentSeoSchema, type ContentSeo } from "@iorder/shared/server/shared/content-seo";
import { getMediaById, getPublishingConfig } from "@/lib/backend";
import { getLocale } from "@/lib/locale";
import { localeTags } from "@iorder/shared/server/translations/locales";
import { ogImagePath, ogImageSize } from "@/lib/og-image";
import { robotsDirectives } from "@/lib/robots-meta";
import { ownCanonical, parseAliasHosts } from "@/lib/canonical-host-redirect";
import { withBrand } from "@iorder/shared/server/shared/seo";

type ContentMetadataInput = {
  title: string;
  description?: string | null;
  /** Đường dẫn public của trang, dùng làm canonical mặc định. */
  path: string;
  /** Canonical do người vận hành nhập trong CMS (ưu tiên hơn đường dẫn trang). */
  canonicalUrl?: string | null;
  image?: { url: string; alt?: string | null } | null;
  type?: "website" | "article";
  /** Chỉ dùng khi `type` là article: Facebook/Zalo/LinkedIn đọc ngày đăng, ngày sửa, chuyên mục và thẻ từ đây. */
  article?: { publishedTime?: Date | null; modifiedTime?: Date | null; section?: string | null; tags?: readonly string[] };
  /** Tác giả thật của bài (CMS): thành thẻ meta author và liên kết rel=author. */
  authors?: ReadonlyArray<{ name: string; url?: string | null }>;
  seo?: ContentSeo;
};

// Tiêu đề trên Google/tab trình duyệt luôn có tên thương hiệu: thêm " | iOrder" khi tiêu đề chưa có chữ iOrder
// (trang danh sách, trang tĩnh trước đây thiếu; trang đã tự thêm thì giữ nguyên, không lặp).
// Quy tắc dùng chung với bản xem trước Google trong CMS (shared/seo.ts) để hai bên luôn hiện cùng một tiêu đề.
export { withBrand };

type InheritedMetadata = Awaited<ResolvingMetadata>;
type PublishingConfig = Awaited<ReturnType<typeof getPublishingConfig>>;
type SharedMedia = Awaited<ReturnType<typeof getMediaById>>;

function mediaFor(mediaId: string | null | undefined) {
  return mediaId ? getMediaById(mediaId) : null;
}

/** Ảnh chia sẻ chọn trong CMS, chỉ khi tệp đó là ảnh. */
function mediaImage(media: SharedMedia, alt: string) {
  return media?.mimeType.startsWith("image/") ? [{ url: media.url, alt: media.altText ?? alt }] : undefined;
}

// Không có metadataBase (chưa cấu hình URL website) thì đường dẫn tương đối không có nghĩa.
function canonicalFor(input: ContentMetadataInput, config: PublishingConfig, inherited: InheritedMetadata) {
  return ownCanonical({ override: input.canonicalUrl, path: input.path, siteUrl: config.siteUrl, aliasHosts: parseAliasHosts(process.env.SITE_ALIAS_HOSTS) }) ?? (inherited.metadataBase ? input.path : undefined);
}

// Thứ tự ảnh chia sẻ: ảnh riêng của nội dung → ảnh mặc định của website (Cài đặt) → ảnh tự sinh theo tên trang
// (cần metadataBase để thành URL tuyệt đối; chưa có URL website thì không tạo).
function shareImages(input: ContentMetadataInput, seo: ContentSeo, ogMedia: SharedMedia, config: PublishingConfig, inherited: InheritedMetadata, ogTitle: string) {
  const siteImages = config.defaultOgMediaId ? inherited.openGraph?.images : undefined;
  const generated = inherited.metadataBase ? [{ url: ogImagePath(seo.openGraph?.title || input.title), width: ogImageSize.width, height: ogImageSize.height, alt: ogTitle }] : undefined;
  const ownImage = input.image ? [{ url: input.image.url, alt: input.image.alt ?? input.title }] : undefined;
  return mediaImage(ogMedia, ogTitle) ?? ownImage ?? siteImages ?? generated;
}

// modifiedTime không được trước publishedTime (dữ liệu nhập tay/nhập khẩu có thể lệch).
function articleFields(article: ContentMetadataInput["article"]) {
  const published = article?.publishedTime ?? undefined;
  const modified = article?.modifiedTime && (!published || article.modifiedTime >= published) ? article.modifiedTime : undefined;
  return { type: "article" as const, publishedTime: published?.toISOString(), modifiedTime: modified?.toISOString(), section: article?.section ?? undefined, tags: article?.tags?.length ? [...article.tags] : undefined };
}

function authorLinks(authors: ContentMetadataInput["authors"]) {
  return authors?.length ? authors.map((author) => ({ name: author.name, url: author.url ?? undefined })) : undefined;
}

// alternates của trang thay toàn bộ alternates của layout, nên kế thừa liên kết RSS (types) từ `parent`.
function alternatesFor(url: string | undefined, inherited: InheritedMetadata): Metadata["alternates"] {
  return url || inherited.alternates?.types ? { canonical: url, types: inherited.alternates?.types ?? undefined } : undefined;
}

function robotsFor(preview: boolean, config: PublishingConfig, seo: ContentSeo) {
  const indexable = !preview && config.allowSearchIndexing;
  return robotsDirectives(indexable && seo.index !== false, indexable && seo.follow !== false);
}

function twitterFor(seo: ContentSeo, images: ReturnType<typeof shareImages>, title: string, description: string | undefined): Metadata["twitter"] {
  return { card: seo.twitter?.card ?? (images?.length ? "summary_large_image" : "summary"), title: seo.twitter?.title || title, description: seo.twitter?.description || description, images };
}

// Metadata của một trang nội dung: canonical trỏ về chính trang (hoặc canonical CMS) và
// Open Graph riêng. Metadata được merge nông, nên openGraph ở đây thay toàn bộ openGraph của
// layout: lấy ảnh và tên site mặc định từ `parent` để không mất khi trang không có ảnh riêng.
export async function contentMetadata(input: ContentMetadataInput, parent: ResolvingMetadata): Promise<Metadata> {
  const inherited = await parent;
  const seo = contentSeoSchema.parse(input.seo ?? {});
  const [config, draft, requestHeaders, ogMedia, twitterMedia] = await Promise.all([
    getPublishingConfig(), draftMode(), headers(),
    mediaFor(seo.openGraph?.imageMediaId),
    mediaFor(seo.twitter?.imageMediaId),
  ]);
  const preview = draft.isEnabled || Boolean(requestHeaders.get("x-iorder-builder-preview"));
  const locale = await getLocale();
  const url = canonicalFor(input, config, inherited);
  const description = input.description ?? undefined;
  const title = withBrand(input.title);
  const ogTitle = seo.openGraph?.title || title;
  const ogDescription = seo.openGraph?.description || description;
  const images = shareImages(input, seo, ogMedia, config, inherited, ogTitle);
  const twitterImages = mediaImage(twitterMedia, input.title) ?? images;
  const common = { title: ogTitle, description: ogDescription, url, locale: localeTags[locale].openGraph, siteName: inherited.openGraph?.siteName ?? undefined, images };
  const openGraph: Metadata["openGraph"] = input.type === "article" ? { ...common, ...articleFields(input.article) } : { ...common, type: "website" };
  return {
    title,
    description,
    authors: authorLinks(input.authors),
    alternates: alternatesFor(url, inherited),
    robots: robotsFor(preview, config, seo),
    openGraph,
    twitter: twitterFor(seo, twitterImages, ogTitle, ogDescription),
  };
}
