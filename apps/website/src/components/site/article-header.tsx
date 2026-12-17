import Image from "next/image";
import { ChevronRight } from "lucide-react";

import { AuthorByline } from "./author-byline";
import { ShareLinks } from "./share-links";
import { SiteLink as Link } from "./site-link";
import type { PostAuthor } from "@/lib/author";
import type { Translate } from "@/lib/translate";

const dateFormatter = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Asia/Ho_Chi_Minh" });

export type ArticleCrumb = { name: string; path?: string | null };

// Phần đầu chung của mọi trang bài (tin tức, khuyến mãi, câu chuyện khách hàng, hướng dẫn…): đường dẫn, tiêu đề,
// chủ đề · ngày đăng · ngày cập nhật · tác giả · thời gian đọc, đoạn mở đầu, chia sẻ, ảnh bìa. Một chỗ quyết định
// kiểu chữ và khoảng cách nên các loại bài trông giống nhau; khung xung quanh (cột bên, danh mục hướng dẫn) do từng trang giữ.
export function ArticleHeader({ t, crumbs, title, topic, publishedAt, updatedAt, author, minutes, excerpt, cover, coverSizes, share = true }: {
  t: Translate;
  /** Các cấp phía trên bài (không gồm bài đang đọc: tiêu đề nằm ngay dưới). */
  crumbs: ArticleCrumb[];
  title: string;
  topic?: { name: string; path?: string | null } | null;
  publishedAt: Date | null;
  updatedAt: Date | null;
  author: PostAuthor | null;
  minutes: number;
  excerpt: string | null;
  cover: { url: string; altText: string | null } | null;
  coverSizes: string;
  share?: boolean;
}) {
  return <>
    <nav aria-label={t("article.breadcrumb")}><ol className="article-crumbs">
      {crumbs.map((crumb, position) => <li key={`${crumb.name}-${position}`}>
        {position ? <ChevronRight aria-hidden="true" size={14} /> : null}
        {crumb.path ? <Link href={crumb.path}>{crumb.name}</Link> : <span>{crumb.name}</span>}
      </li>)}
    </ol></nav>
    <h1 className="article-title" data-builder-field="title">{title}</h1>
    <p className="news-meta article-meta">
      {topic ? topic.path ? <Link className="news-meta__topic hover:underline" href={topic.path}>{topic.name}</Link> : <span className="news-meta__topic">{topic.name}</span> : null}
      {publishedAt ? <time dateTime={publishedAt.toISOString()}>{dateFormatter.format(publishedAt)}</time> : null}
      {updatedAt ? <span>{t("article.updated")} <time dateTime={updatedAt.toISOString()}>{dateFormatter.format(updatedAt)}</time></span> : null}
      <AuthorByline author={author} t={t} />
      <span>{t("article.readMinutes", { minutes })}</span>
    </p>
    {excerpt ? <p className="article-lead" data-builder-field="excerpt">{excerpt}</p> : null}
    {share ? <ShareLinks /> : null}
    {cover ? <Image alt={cover.altText ?? title} className="article-cover" data-builder-field="cover" height={630} preload fetchPriority="high" sizes={coverSizes} src={cover.url} width={1200} /> : null}
  </>;
}
