import type { PostContentDocument, PublicPostSummary } from "@iorder/shared/server/posts/posts.contract";
import { keywordKey } from "@iorder/shared/server/seo-keywords/seo-keywords";
import { richPlainText } from "@iorder/shared/server/shared/rich-text";

import { getPublishedPostSummaries, getTaxonomy } from "@/lib/backend";

export type NewsTopic = { slug: string; name: string; count: number };

export { newsLabel, newsPostPath } from "./post-links";
export const newsTopicPath = (slug: string) => `/news/category/${slug}`;

/**
 * Dữ liệu trang Tin tức: mọi bài trừ hướng dẫn (hướng dẫn có trang riêng), mới nhất trước; các chủ đề là chuyên mục
 * đang có bài, theo thứ tự sắp xếp trong CMS › Chuyên mục & Thẻ.
 */
export async function getNewsIndex(): Promise<{ posts: PublicPostSummary[]; topics: NewsTopic[] }> {
  const [all, taxonomy] = await Promise.all([getPublishedPostSummaries(), getTaxonomy().catch(() => null)]);
  const posts = all.filter((post) => post.type !== "guide");
  const counts = new Map<string, number>();
  for (const post of posts) for (const category of post.categories) counts.set(category.slug, (counts.get(category.slug) ?? 0) + 1);
  const topics = (taxonomy?.categories ?? []).flatMap((category) => counts.has(category.slug) ? [{ slug: category.slug, name: category.name, count: counts.get(category.slug) ?? 0 }] : []);
  return { posts, topics };
}

/** Số trang từ `?trang=`: không hợp lệ hoặc nhỏ hơn 2 coi là trang 1. */
export function parseNewsPage(value: string | string[] | undefined) {
  const page = Number(Array.isArray(value) ? value[0] : value);
  return Number.isInteger(page) && page > 1 ? page : 1;
}

const featuredCount = 5;
const firstPageGrid = 9;
const pageSize = 12;

/**
 * Chia trang. Có khối nổi bật (trang Tin tức): trang 1 = 5 bài nổi bật (1 lớn + 4 nhỏ) + 9 bài lưới, các trang sau 12 bài.
 * Không có (trang chuyên mục): 12 bài mỗi trang.
 */
export function paginateNews(posts: PublicPostSummary[], page: number, withFeatured: boolean) {
  if (!withFeatured) {
    const totalPages = Math.max(1, Math.ceil(posts.length / pageSize));
    return { featured: [], grid: posts.slice((page - 1) * pageSize, page * pageSize), totalPages };
  }
  const head = featuredCount + firstPageGrid;
  const totalPages = posts.length <= head ? 1 : 1 + Math.ceil((posts.length - head) / pageSize);
  if (page === 1) return { featured: posts.slice(0, featuredCount), grid: posts.slice(featuredCount, head), totalPages };
  const start = head + (page - 2) * pageSize;
  return { featured: [], grid: posts.slice(start, start + pageSize), totalPages };
}

/** Thời gian đọc ước tính (khoảng 220 từ/phút, tối thiểu 1 phút). */
export function readingMinutes(content: PostContentDocument) {
  const text = content.version === 2 ? richPlainText(content.doc) : content.blocks.map((block) => block.type === "paragraph" ? block.text : [block.heading, ...block.items].join(" ")).join(" ");
  return Math.max(1, Math.round(text.split(/\s+/).filter(Boolean).length / 220));
}

/** Bài liên quan: cùng chuyên mục đầu tiên trước, thiếu thì bù bằng bài mới nhất; không lặp bài đang đọc. */
export function relatedNews(posts: PublicPostSummary[], current: { id: string; categories: { slug: string }[] }, limit = 3) {
  const others = posts.filter((post) => post.id !== current.id);
  const topic = current.categories[0]?.slug;
  const same = topic ? others.filter((post) => post.categories.some((category) => category.slug === topic)) : [];
  return [...same, ...others.filter((post) => !same.includes(post))].slice(0, limit);
}

// Từ quá chung (có trong hầu hết tên sản phẩm/bài viết) không dùng để đoán liên quan.
const readingStopWords = new Set(["phan", "mem", "quan", "ly", "iorder", "cho", "va", "cua", "cac", "voi", "la", "mot", "nhung", "tu", "tai", "trong", "he", "thong", "giai", "phap", "dich", "vu", "ev", "doanh", "nghiep", "moi", "ngay"]);
const readingWords = (text: string) => new Set(keywordKey(text).split(" ").filter((word) => word.length > 1 && !readingStopWords.has(word)));

/**
 * Bài nên đọc thêm cho một chủ đề (trang sản phẩm, giải pháp, danh sách): chấm theo số từ chung với tiêu đề, thẻ, chuyên mục (tóm tắt tính nửa),
 * cần ít nhất 2 điểm mới coi là liên quan; mới hơn đứng trước khi bằng điểm. Không đủ bài liên quan thì `related` = false và trả bài mới nhất,
 * để trang nào cũng có liên kết tới bài viết (Google hay theo liên kết từ trang đã đọc để tìm bài mới).
 */
export function pickRelatedReading(posts: PublicPostSummary[], topic: string, limit = 4): { posts: PublicPostSummary[]; related: boolean } {
  const want = readingWords(topic);
  const scored = posts.map((post) => {
    const strong = readingWords([post.title, ...post.tags.map((term) => term.name), ...post.categories.map((term) => term.name)].join(" "));
    const weak = readingWords(post.excerpt ?? "");
    let score = 0;
    for (const word of want) score += strong.has(word) ? 1 : weak.has(word) ? 0.5 : 0;
    return { post, score };
  });
  const related = scored.filter((entry) => entry.score >= 2).sort((a, b) => b.score - a.score).map((entry) => entry.post).slice(0, limit);
  return related.length >= 2 ? { posts: related, related: true } : { posts: posts.slice(0, limit), related: false };
}
