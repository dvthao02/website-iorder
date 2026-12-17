import type { MetadataRoute } from "next";
import { getEquipment } from "@/lib/backend";
import { getPublishedAuthorSummaries } from "@/lib/backend";
import { getPublishedOfferingSummaries } from "@/lib/backend";
import { getPublishedPageSummaries } from "@/lib/backend";
import { getPublishedPostSummaries } from "@/lib/backend";
import { getPublishingConfig } from "@/lib/backend";
import { getTaxonomy } from "@/lib/backend";
import { getBranchSiteList } from "@/lib/backend";
import { equipmentPublicPath, pagePublicPath } from "@iorder/shared/server/shared/content-paths";
import { branchOfEquipmentSlug, branchProductsPageSlug, branchProductsPath } from "@iorder/shared/server/shared/branch-site-paths";
import { isSitemapEligible } from "@iorder/shared/server/shared/content-seo";

export const revalidate = 0;

const catalogByType = { software: "software", solution: "solutions" } as const;
// Trang thẻ không vào sitemap (danh sách bài trùng với chuyên mục, Google hay coi là nội dung mỏng); vẫn mở được và Google vẫn gặp qua liên kết trong bài.
const sitemapCategoryMinPosts = 3;
// Mọi URL public là một Trang: chỉ liệt kê trang đã xuất bản. Trang hệ thống dùng route riêng
// (publicPath), trang website nhánh dưới đường dẫn của nhánh (vd. /ev), trang tự tạo khác dưới /pages/{slug}; phần neo trong trang khác (#) không có URL riêng.
function pagePath(slug: string) { const path = pagePublicPath(slug); return path.includes("#") ? null : path; }
function url(path: string, siteUrl: string) { return new URL(path, siteUrl).toString(); }
// Ảnh bìa đi kèm URL trong sitemap để Google Hình ảnh khám phá và gắn ảnh với đúng trang.
function withImage(imagePath: string | null | undefined, siteUrl: string) { return imagePath ? { images: [url(imagePath, siteUrl)] } : {}; }

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const config = await getPublishingConfig();
  const siteUrl = config.siteUrl;
  if (!siteUrl || !config.allowSearchIndexing) return [];
  const [branchSites, pages, posts, equipment, taxonomy, authors, ...offeringLists] = await Promise.all([getBranchSiteList(), getPublishedPageSummaries(), getPublishedPostSummaries(), getEquipment(true), getTaxonomy(), getPublishedAuthorSummaries(), ...Object.keys(catalogByType).map(type => getPublishedOfferingSummaries(type))]);
  return [
    // Trung tâm hỗ trợ: trang tổng hợp dựng từ dữ liệu CMS (không phải một Trang riêng).
    { url: url("/support", siteUrl) },
    ...pages.filter(page => isSitemapEligible(page.seo)).flatMap(page => { const path = pagePath(page.slug); return path ? [{ url: url(path, siteUrl), lastModified: page.updatedAt }] : []; }),
    ...posts.filter(post => isSitemapEligible(post.seo)).map(post => ({ url: url(post.type === "guide" ? `/support/guides/${post.slug}` : `/news/${post.slug}`, siteUrl), lastModified: post.updatedAt, ...withImage(post.cover?.url, siteUrl) })),
    // Danh sách sản phẩm của website nhánh là route riêng; có Trang CMS <tiền tố>products (vd. ev-products) thì trang đó đã nằm trong phần Trang ở trên.
    ...branchSites.filter(site => site.hasProducts && equipment.some(item => branchOfEquipmentSlug(item.slug)?.id === site.id) && !pages.some(page => page.slug === branchProductsPageSlug(site))).map(site => ({ url: url(branchProductsPath(site), siteUrl) })),
    ...equipment.filter(item => isSitemapEligible(item.seo)).map(item => ({ url: url(equipmentPublicPath(item.slug), siteUrl), lastModified: item.updatedAt, ...withImage(item.coverUrl, siteUrl) })),
    // Chuyên mục ít bài là trang mỏng (chủ yếu lặp lại tiêu đề, mô tả của bài): chỉ đưa chuyên mục đủ bài vào sitemap để Google dồn sức đọc bài thật.
    ...taxonomy.categories.filter(category => posts.filter(post => post.categories.some(term => term.slug === category.slug)).length >= sitemapCategoryMinPosts).map(category => ({ url: url(`/news/category/${category.slug}`, siteUrl), lastModified: category.updatedAt })),
    // Trang tác giả: chỉ tác giả đã bật trang và có bài đang hiển thị (cùng điều kiện với chính trang).
    ...authors.map(author => ({ url: url(`/author/${author.slug}`, siteUrl), lastModified: author.updatedAt })),
    ...offeringLists.flatMap((items, index) => items.filter(item => isSitemapEligible(item.seo)).map(item => ({ url: url(`/${Object.values(catalogByType)[index]}/${item.slug}`, siteUrl), lastModified: item.publishedAt ?? undefined, ...withImage(item.cover?.url, siteUrl) }))),
  ];
}
