import { getEquipment, getEquipmentGroups } from "../equipment/equipment.service";
import { findBuilderPreview, writeBuilderPreview } from "./builder-preview.repository";
import { builderPreviewRequestSchema } from "./builder-preview.contract";
import { createPreviewToken, verifyPreviewToken } from "./preview-token";
import { equipmentPublicPath, offeringPublicPath, pagePublicPath, postPublicPath } from "../shared/content-paths";
import { getAuthorProfileForPreview } from "../authors/authors.service";
import { publicPostDetailSchema } from "../posts/posts.contract";
import { getTaxonomy } from "../taxonomy/taxonomy.service";
import { publicPageSchema } from "../pages/pages.contract";
import { publicOfferingDetailSchema } from "../offerings/offering-content.contract";
import { getMediaById } from "../media/media.service";

export async function saveBuilderPreview(ownerId: string, input: unknown) {
  const parsed = builderPreviewRequestSchema.parse(input);
  const row = await writeBuilderPreview(ownerId, parsed);
  return row ? { token: createPreviewToken("builder", row.id), sequence: row.sequence } : undefined;
}

export async function readBuilderPreview(token: string | null | undefined) {
  const claims = verifyPreviewToken(token);
  if (claims?.kind !== "builder") return undefined;
  const preview = await findBuilderPreview(claims.id);
  if (!preview) return undefined;
  const path = preview.document.kind === "post" ? postPublicPath(preview.document.values.slug, preview.document.values.type) : preview.document.kind === "page" ? pagePublicPath(preview.document.values.slug) : preview.document.kind === "equipment" ? equipmentPublicPath(preview.document.values.slug) : offeringPublicPath(preview.document.values.slug, preview.document.values.type);
  return path ? { ...preview, path } : undefined;
}

type BuilderPreview = NonNullable<Awaited<ReturnType<typeof readBuilderPreview>>>;
type PreviewValues<Kind extends BuilderPreview["document"]["kind"]> = Extract<BuilderPreview["document"], { kind: Kind }>["values"];

function pagePreviewContent(values: PreviewValues<"page">) {
  return { page: publicPageSchema.parse({ title: values.title, slug: values.slug, template: values.template, seoTitle: values.seoTitle, seoDescription: values.seoDescription, canonicalUrl: values.canonicalUrl, seo: values.seo, blocks: values.blocks.filter(block => block.isEnabled) }), systemPageExists: true };
}

async function equipmentPreviewContent(preview: BuilderPreview, values: PreviewValues<"equipment">) {
  const [all, groups, cover] = await Promise.all([getEquipment(true), getEquipmentGroups(), values.coverMediaId ? getMediaById(values.coverMediaId) : null]);
  const group = groups.find(group => group.id === values.groupId);
  return { equipment: [...all.filter(item => item.id !== preview.documentId && item.slug !== values.slug), { ...values, id: preview.documentId ?? preview.id, groupName: group?.name ?? "", groupSlug: group?.slug ?? "", groupCoverMediaId: group?.coverMediaId ?? null, coverUrl: cover?.mimeType.startsWith("image/") ? cover.url : null, coverAlt: cover?.altText ?? null, version: 0, updatedAt: new Date() }] };
}

async function postPreviewContent(preview: BuilderPreview, values: PreviewValues<"post">) {
  const [media, taxonomy, authorProfile] = await Promise.all([values.coverMediaId ? getMediaById(values.coverMediaId) : null, getTaxonomy(), getAuthorProfileForPreview(values.authorProfileId)]);
  const now = new Date();
  // Bản nháp chưa xuất bản vẫn hiện ngày hôm nay để người viết thấy đúng dòng chủ đề · ngày · thời gian đọc.
  return { post: publicPostDetailSchema.parse({
    id: preview.documentId ?? preview.id, type: values.type, title: values.title, slug: values.slug, excerpt: values.excerpt,
    publishedAt: now, createdAt: now, updatedAt: now,
    cover: media?.mimeType.startsWith("image/") ? { url: media.url, altText: media.altText } : null,
    categories: taxonomy.categories.filter(item => values.categoryIds.includes(item.id)).map(({ id, name, slug }) => ({ id, name, slug })),
    tags: taxonomy.tags.filter(item => values.tagIds.includes(item.id)).map(({ id, name, slug }) => ({ id, name, slug })),
    authorName: values.authorName ?? null, authorTitle: values.authorTitle ?? null, authorUrl: values.authorUrl ?? null, authorProfile,
    content: values.content, seoTitle: values.seoTitle, seoDescription: values.seoDescription, canonicalUrl: values.canonicalUrl, seo: values.seo,
  }) };
}

async function offeringPreviewContent(preview: BuilderPreview, values: PreviewValues<"offering">) {
  const media = values.coverMediaId ? await getMediaById(values.coverMediaId) : null;
  return { offering: publicOfferingDetailSchema.parse({
    id: preview.documentId ?? preview.id, type: values.type, title: values.title, slug: values.slug,
    summary: values.summary, content: values.content, icon: values.icon, isFeatured: values.isFeatured, sortOrder: values.sortOrder,
    seoTitle: values.seoTitle, seoDescription: values.seoDescription, canonicalUrl: values.canonicalUrl, seo: values.seo,
    publishedAt: null, cover: media?.mimeType.startsWith("image/") ? { url: media.url, altText: media.altText, width: null, height: null } : null,
  }) };
}

// Mỗi loại tài liệu trả đúng một khóa (page/equipment/post/offering); kiểu chung để nơi gọi đọc `.page`, `.offering`… (khóa không có là undefined).
type BuilderPreviewContent = Partial<Awaited<ReturnType<typeof pagePreviewContent>> & Awaited<ReturnType<typeof equipmentPreviewContent>> & Awaited<ReturnType<typeof postPreviewContent>> & Awaited<ReturnType<typeof offeringPreviewContent>>>;

export async function builderPreviewPublicContent(preview: BuilderPreview): Promise<BuilderPreviewContent> {
  const document = preview.document;
  if (document.kind === "page") return pagePreviewContent(document.values);
  if (document.kind === "equipment") return equipmentPreviewContent(preview, document.values);
  if (document.kind === "post") return postPreviewContent(preview, document.values);
  return offeringPreviewContent(preview, document.values);
}
