import type { Metadata, ResolvingMetadata } from "next";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight, Headset, MessageSquareText, Phone } from "lucide-react";

import { ArticleToc } from "@/components/site/article-toc";
import { GuideDocsLayout } from "@/components/site/guide-docs";
import { ArticleHeader } from "@/components/site/article-header";
import { authorMetaUrl, resolvePostAuthor } from "@/lib/author";
import { ContentJsonLd } from "@/components/site/content-json-ld";
import { PostContent } from "@/components/site/post-content";
import { ReadingProgress } from "@/components/site/reading-progress";
import { SiteHeader } from "@/components/site/site-header";
import { getT } from "@/lib/messages";
import type { Translate } from "@/lib/translate";
import { SiteLink as Link } from "@/components/site/site-link";
import { visibleUpdatedAt } from "@/lib/article-dates";
import { articleImagePath } from "@/lib/article-image";
import { articleOutline } from "@/lib/article-outline";
import { getBuilderPreviewContext } from "@/lib/builder-preview";
import { getPublishedPage, getPublishedPostBySlug, getPublishingConfig, getSiteProfile } from "@/lib/backend";
import { getGuideIndex } from "@/lib/guides";
import { readingMinutes } from "@/lib/news";
import { contentMetadata } from "@/lib/page-metadata";
import { articleJsonLd, breadcrumbJsonLd } from "@/lib/structured-data";
import { seoTitleLimit, suggestSeoDescription } from "@iorder/shared/server/shared/seo";

export const revalidate = 0;

type SupportGuideDetailPageProps = { params: Promise<{ slug: string }> };

// Bài nhập từ Word đặt tên theo tính năng ("Bán hàng", "Kết ca") nên tiêu đề Google quá ngắn và không nói đây là hướng dẫn.
// Khi người vận hành chưa đặt tiêu đề SEO: "Hướng dẫn Bán hàng trên phần mềm iOrder"; quá 60 ký tự thì dùng dạng ngắn "… | Hướng dẫn iOrder".
function guideTitle(title: string, t: Translate) {
  if (/hướng dẫn/i.test(title)) return title;
  const full = t("guide.metaTitleFull", { title });
  return full.length <= seoTitleLimit ? full : t("guide.metaTitleShort", { title });
}

export async function generateMetadata({ params }: SupportGuideDetailPageProps, parent: ResolvingMetadata): Promise<Metadata> {
  const t = await getT();
  const post = await getPublishedPostBySlug((await params).slug);
  const author = post?.type === "guide" ? resolvePostAuthor(post) : null;
  const siteUrl = author ? (await getPublishingConfig()).siteUrl ?? undefined : undefined;
  return post?.type === "guide"
    ? contentMetadata({ title: post.seoTitle ?? guideTitle(post.title, t), description: post.seoDescription ?? suggestSeoDescription(post.excerpt, post.content), path: `/support/guides/${post.slug}`, canonicalUrl: post.canonicalUrl, seo: post.seo, image: post.cover ? { url: post.cover.url, alt: post.cover.altText } : null, authors: author ? [{ name: author.name, url: authorMetaUrl(author, siteUrl) }] : undefined, type: "article", article: { publishedTime: post.publishedAt, modifiedTime: post.updatedAt, section: post.categories[0]?.name, tags: post.tags.map((tag) => tag.name) } }, parent)
    : { title: t("guide.notFoundTitle") };
}

type GuidePost = NonNullable<Awaited<ReturnType<typeof getPublishedPostBySlug>>>;
type GuideEntries = Awaited<ReturnType<typeof getGuideIndex>>["entries"];
type GuideEntry = GuideEntries[number];
type SiteProfile = Awaited<ReturnType<typeof getSiteProfile>>;

function guideNeighbours(entries: GuideEntries, href: string) {
  const position = entries.findIndex((entry) => entry.href === href);
  const previous = position > 0 ? entries[position - 1] : null;
  const next = position >= 0 ? entries[position + 1] ?? null : null;
  return { previous, next };
}

async function guideJsonLd({ author, category, config, href, post, profile, site }: { author: ReturnType<typeof resolvePostAuthor>; category: GuidePost["categories"][number] | null; config: Awaited<ReturnType<typeof getPublishingConfig>>; href: string; post: GuidePost; profile: SiteProfile; site: string }) {
  return <ContentJsonLd seo={post.seo} title={post.title} description={post.seoDescription} path={href} defaults={[articleJsonLd(site, { title: post.title, description: post.seoDescription ?? suggestSeoDescription(post.excerpt, post.content), path: href, imagePath: await articleImagePath(post.cover?.url, config.defaultOgMediaId), publishedAt: post.publishedAt, modifiedAt: post.updatedAt, section: category?.name, keywords: post.tags.map((tag) => tag.name), author: author ? { name: author.name, jobTitle: author.jobTitle, pagePath: author.pagePath, profileUrl: author.profileUrl } : null, publisherName: profile?.companyName ?? "iOrder" }), breadcrumbJsonLd(site, [{ name: "Trang chủ", path: "/" }, { name: "Hỗ trợ", path: "/support" }, { name: "Hướng dẫn sử dụng", path: "/support/guides" }, { name: post.title, path: href }])]} />;
}

function guidePager(previous: GuideEntry | null, next: GuideEntry | null, t: Translate) {
  if (!previous && !next) return null;
  return <nav aria-label={t("guide.otherLabel")} className="mt-12 grid gap-3 border-t border-line pt-8 sm:grid-cols-2">
    {previous ? <Link className="guide-pager group" href={previous.href}><span className="guide-pager__label"><ArrowLeft aria-hidden="true" size={16} />{t("guide.previous")}</span><span className="guide-pager__title">{previous.title}</span></Link> : <span aria-hidden="true" className="hidden sm:block" />}
    {next ? <Link className="guide-pager guide-pager--next group" href={next.href}><span className="guide-pager__label">{t("guide.next")}<ArrowRight aria-hidden="true" size={16} /></span><span className="guide-pager__title">{next.title}</span></Link> : null}
  </nav>;
}

function guideHelp(profile: SiteProfile, hasRemotePage: boolean, t: Translate) {
  return <aside aria-label={t("guide.helpLabel")} className="guide-help">
    <div>
      <p className="m-0 text-lead font-bold text-ink">{t("guide.helpTitle")}</p>
      <p className="mt-1 mb-0 text-small text-muted">{t("support.bandText", { hours: profile?.workingHours ? ` (${profile.workingHours})` : "" })}</p>
    </div>
    <div className="flex flex-wrap gap-2">
      {profile?.hotline ? <a className="button button--primary" href={`tel:${profile.hotline.replace(/[^\d+]/g, "")}`}><Phone aria-hidden="true" size={17} />{profile.hotline}</a> : null}
      {hasRemotePage ? <Link className="button button--secondary" href="/support/remote"><Headset aria-hidden="true" size={17} />{t("support.remote")}</Link> : null}
      <Link className="button button--secondary" href="/contact"><MessageSquareText aria-hidden="true" size={17} />{t("guide.sendRequest")}</Link>
    </div>
  </aside>;
}

// Bài hướng dẫn trong khung tài liệu: danh mục hướng dẫn bên trái (bài đang xem được tô), bài ở giữa trên nền thẻ trắng
// (đường dẫn, tiêu đề, chuyên mục, ngày cập nhật, ảnh bìa, nội dung), mục lục bám theo bên phải; cuối bài có bài trước/sau
// theo đúng thứ tự danh mục và hộp "Cần thêm trợ giúp?".
export default async function SupportGuideDetailPage({ params }: SupportGuideDetailPageProps) {
  const t = await getT();
  const post = await getPublishedPostBySlug((await params).slug);
  if (!post || post.type !== "guide") notFound();
  const [config, profile, index, remotePage] = await Promise.all([getPublishingConfig(), getSiteProfile(), getGuideIndex(), getPublishedPage("remote-support")]);
  const site = config.siteUrl;
  const author = resolvePostAuthor(post);
  const href = `/support/guides/${post.slug}`;
  const { document, toc } = articleOutline(post.content, post.title);
  const { previous, next } = guideNeighbours(index.entries, href);
  const category = post.categories[0] ?? null;
  const updatedAt = visibleUpdatedAt(post.publishedAt, post.updatedAt);
  // Trong khung xem trước của CMS: bấm vào tiêu đề, tóm tắt, ảnh bìa, nội dung thì CMS nhảy tới đúng ô cần sửa.
  const builderBlock = (await getBuilderPreviewContext())?.document.kind === "post" ? 0 : undefined;
  const jsonLd = site ? await guideJsonLd({ author, category, config, href, post, profile, site }) : null;

  return (
    <>
      <SiteHeader />
      <ReadingProgress target=".guide-article" />
      {jsonLd}
      <main id="noi-dung">
        <GuideDocsLayout t={t} activeHref={href} groups={index.groups} toc={toc.length >= 2 ? <ArticleToc entries={toc} /> : null}>
          <article className="guide-article" data-builder-block={builderBlock}>
            <ArticleHeader author={author} cover={post.cover} coverSizes="(min-width: 1280px) 48rem, (min-width: 1024px) 60vw, 100vw" crumbs={[{ name: t("crumb.support"), path: "/support" }, { name: t("guide.title"), path: "/support/guides" }]} excerpt={post.excerpt} minutes={readingMinutes(post.content)} publishedAt={post.publishedAt} share={false} t={t} title={post.title} topic={category ? { name: category.name } : null} updatedAt={updatedAt} />
            <div className="article-body" data-builder-field="content"><PostContent altSubject={post.title} document={document} t={t} tocClassName="xl:hidden" /></div>
            {guidePager(previous, next, t)}
          </article>
          {guideHelp(profile, Boolean(remotePage), t)}
        </GuideDocsLayout>
      </main>
    </>
  );
}
