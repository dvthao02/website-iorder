import type { Metadata, ResolvingMetadata } from "next";
import { CircleCheck, Sparkles, UsersRound } from "lucide-react";
import { contentMetadata } from "@/lib/page-metadata";
import { notFound } from "next/navigation";
import { BuilderAnchor } from "@/components/site/builder-anchor";

import { ChipList, DetailHero } from "@/components/site/detail-hero";
import { OfferingContent } from "@/components/site/offering-content";
import { RelatedReading } from "@/components/site/related-reading";
import { loadBlockImages } from "@/components/site/section-blocks";
import { SiteHeader } from "@/components/site/site-header";
import { getT } from "@/lib/messages";
import { getBuilderPreviewContext } from "@/lib/builder-preview";
import { getOfferingTypeFromCatalogPath, getPublishedOfferingBySlug, getPublishingConfig, getSiteProfile } from "@/lib/backend";
import { ContentJsonLd } from "@/components/site/content-json-ld";
import { breadcrumbJsonLd, lowestPlanPriceVnd, serviceJsonLd, softwareApplicationJsonLd } from "@/lib/structured-data";

export const revalidate = 0;

type OfferingDetailPageProps = {
  params: Promise<{ catalog: string; slug: string }>;
};

const catalogLabelKeys = {
  solutions: "catalog.solutions",
  software: "catalog.software",
} as const;

export async function generateMetadata({ params }: OfferingDetailPageProps, parent: ResolvingMetadata): Promise<Metadata> {
  const { catalog, slug } = await params;
  const type = getOfferingTypeFromCatalogPath(catalog);

  if (!type) {
    return { title: (await getT())("offering.notFoundTitle") };
  }

  const offering = await getPublishedOfferingBySlug(type, slug);

  return offering
    ? contentMetadata({ title: offering.seoTitle ?? offering.title, description: offering.seoDescription ?? offering.summary, path: `/${catalog}/${offering.slug}`, canonicalUrl: offering.canonicalUrl, seo: offering.seo, image: offering.cover ? { url: offering.cover.url, alt: offering.cover.altText } : null }, parent)
    : { title: (await getT())("offering.notFoundTitle") };
}

type T = Awaited<ReturnType<typeof getT>>;
type Offering = NonNullable<Awaited<ReturnType<typeof getPublishedOfferingBySlug>>>;
type OfferingType = NonNullable<ReturnType<typeof getOfferingTypeFromCatalogPath>>;
type Profile = Awaited<ReturnType<typeof getSiteProfile>>;
type OfferingPage = { catalog: string; label: string; offering: Offering; type: OfferingType; t: T };

// Phần mềm có giá đọc được từ bảng giá → SoftwareApplication; Google đòi giá hoặc đánh giá thật cho loại này,
// thiếu thì Search Console báo lỗi, nên phần mềm chưa có giá số, giải pháp và dịch vụ vẫn là Service.
function offeringJsonLd(site: string, { catalog, offering, type }: OfferingPage, profile: Profile) {
  const input = { name: offering.title, description: offering.seoDescription ?? offering.summary, path: `/${catalog}/${offering.slug}`, imagePath: offering.cover?.url ?? null };
  const priceVnd = type === "software" ? lowestPlanPriceVnd(offering.content.pricing?.plans) : null;
  const companyName = profile?.companyName ?? "iOrder";
  return priceVnd
    ? softwareApplicationJsonLd(site, { ...input, publisherName: companyName, category: offering.content.category, priceVnd })
    : serviceJsonLd(site, { ...input, providerName: companyName });
}

function offeringStructuredData(site: string | null | undefined, page: OfferingPage, profile: Profile) {
  const { catalog, label, offering, t } = page;
  return site ? <ContentJsonLd seo={offering.seo} title={offering.title} description={offering.seoDescription} path={`/${catalog}/${offering.slug}`} faq={offering.content.faq.map(([question, answer]) => ({ question, answer }))} defaults={[offeringJsonLd(site, page, profile), breadcrumbJsonLd(site, [{ name: t("crumb.home"), path: "/" }, { name: label, path: `/${catalog}` }, { name: offering.title, path: `/${catalog}/${offering.slug}` }])]} /> : null;
}

// Tạm ẩn số liệu phần mềm vì dữ liệu hiện có chưa được xác nhận.
function heroMetrics({ offering, type, t }: OfferingPage) {
  return type !== "software" && offering.content.metrics.length ? <ul aria-label={t("offering.highlights")} data-builder-field="metrics" className="m-0 mt-6 flex list-none flex-wrap gap-x-6 gap-y-2 p-0">{offering.content.metrics.map(metric => <li className="flex items-center gap-2 font-semibold text-ink" key={metric}><CircleCheck aria-hidden="true" className="shrink-0 text-accent-green" size={20} />{metric}</li>)}</ul> : null;
}

function softwareFacts(content: Offering["content"], t: T) {
  return <dl className="m-0 mt-6 grid gap-4 text-small text-muted">
    {content.bestFor ? <div className="grid grid-cols-[1.125rem_minmax(0,1fr)] items-start gap-x-3 text-left"><UsersRound aria-hidden="true" className="mt-0.5 text-brand-700" size={18} /><div className="min-w-0"><dt className="font-semibold text-brand-700">{t("offering.bestFor")}</dt><dd className="m-0 mt-1 leading-6 text-ink" data-builder-field="bestFor">{content.bestFor}</dd></div></div> : null}
    {content.keyValue ? <div className="grid grid-cols-[1.125rem_minmax(0,1fr)] items-start gap-x-3 text-left"><Sparkles aria-hidden="true" className="mt-0.5 text-accent-violet" size={18} /><div className="min-w-0"><dt className="font-semibold text-accent-violet">{t("offering.keyValue")}</dt><dd className="m-0 mt-1 leading-6 text-ink" data-builder-field="keyValue">{content.keyValue}</dd></div></div> : null}
  </dl>;
}

function inlineFacts(content: Offering["content"], t: T) {
  return <dl className="m-0 mt-4 grid gap-2 text-small text-muted">
    {content.bestFor ? <div className="flex flex-wrap items-center gap-x-2"><dt className="flex items-center gap-2 font-semibold text-brand-700"><UsersRound aria-hidden="true" size={18} />{t("offering.bestForColon")}</dt><dd className="m-0 font-semibold text-ink" data-builder-field="bestFor">{content.bestFor}</dd></div> : null}
    {content.keyValue ? <div className="flex flex-wrap items-center gap-x-2"><dt className="flex items-center gap-2 font-semibold text-accent-violet"><Sparkles aria-hidden="true" size={18} />{t("offering.keyValueColon")}</dt><dd className="m-0 font-semibold text-ink" data-builder-field="keyValue">{content.keyValue}</dd></div> : null}
  </dl>;
}

// Khi nội dung dựng bằng thành phần, "Phù hợp với" và "Giá trị nổi bật" thuộc phần đầu trang (bản cũ hiện trong phần Tổng quan).
function heroFacts({ offering, type, t }: OfferingPage) {
  const { content } = offering;
  const shown = Boolean(content.blocks && (content.bestFor || content.keyValue));
  return [type === "software" && shown ? softwareFacts(content, t) : null, type !== "software" && shown ? inlineFacts(content, t) : null] as const;
}

function coverImage({ offering, type, t }: OfferingPage) {
  if (!offering.cover) return null;
  const alt = offering.cover.altText ?? (type === "software" ? t("offering.coverSoftware", { name: offering.title }) : t("offering.coverSolution", { name: offering.title }));
  return { url: offering.cover.url, alt, width: offering.cover.width, height: offering.cover.height };
}

function offeringHero(page: OfferingPage, heroExtraImages: { url: string; alt: string; width?: number | null; height?: number | null }[], inBuilder: boolean) {
  const { catalog, label, offering, t } = page;
  const hero = offering.content.appearance?.hero;
  const [softwareFactList, inlineFactList] = heroFacts(page);
  return <BuilderAnchor active={inBuilder} index={-1}>
    <DetailHero
      background={hero?.background}
      height={hero?.height}
      layout={hero?.layout}
      appearance={hero?.appearance}
      back={{ href: `/${catalog}`, label: t("offering.allOf", { label: label.toLowerCase() }) }}
      extraImages={heroExtraImages}
      image={coverImage(page)}
      label={offering.content.category ?? label}
      primary={{ label: t("offering.freeAdvice"), href: "/contact" }}
      secondary={offering.content.pricing ? { label: t("offering.viewPricing"), href: "#bang-gia" } : null}
      summary={offering.summary}
      title={offering.title}
    >
      {heroMetrics(page)}
      {softwareFactList}
      {inlineFactList}
      <ChipList items={offering.content.tags.map(tag => ({ key: tag, text: tag }))} field="tags" label={t("offering.relatedTopics")} />
    </DetailHero>
  </BuilderAnchor>;
}

function relatedTopic(offering: Offering) {
  return [offering.title, offering.content.category, ...offering.content.tags].filter(Boolean).join(" ");
}

export default async function OfferingDetailPage({ params }: OfferingDetailPageProps) {
  const t = await getT();
  const { catalog, slug } = await params;
  const type = getOfferingTypeFromCatalogPath(catalog);
  const labelKey = catalogLabelKeys[catalog as keyof typeof catalogLabelKeys];
  const label = labelKey ? t(labelKey) : undefined;

  if (!type || !label) {
    notFound();
  }

  const [offering, config, profile] = await Promise.all([getPublishedOfferingBySlug(type, slug), getPublishingConfig(), getSiteProfile()]);
  // Trong canvas CMS, phần đầu trang là mục số 1 của trình dựng (chỉ số -1) để bấm chọn được.
  const inBuilder = Boolean(await getBuilderPreviewContext());

  if (!offering) {
    notFound();
  }

  const page: OfferingPage = { catalog, label, offering, type, t };
  // Phần đầu trang là thành phần "Phần đầu trang" đầu danh sách (cùng loại với trang chủ) thì PageBlockRenderer vẽ nó; không thì dùng khối cố định bên dưới.
  const heroBlock = offering.content.blocks?.[0];
  const heroIsBlock = heroBlock?.type === "hero" && heroBlock.isEnabled;
  // Ảnh trượt thêm của phần đầu trang cố định (CMS: Bố cục khối › Ảnh trượt thêm).
  const heroExtraImages = (await loadBlockImages(offering.content.appearance?.hero?.extraMediaIds ?? [])).map(media => ({ url: media.url, alt: media.altText ?? offering.title, width: media.width, height: media.height }));

  return (
    <>
      <SiteHeader />
      {offeringStructuredData(config.siteUrl, page, profile)}
      {/* Phần đầu chiếm một màn hình như trang chủ; các phần nội dung phía dưới cũng mỗi phần một màn hình. */}
      <main id="noi-dung">
        {heroIsBlock ? null : offeringHero(page, heroExtraImages, inBuilder)}
        <OfferingContent closing={{ title: offering.title, hotline: profile?.hotline ?? null }} content={offering.content} reading={inBuilder ? null : tone => <RelatedReading tone={tone} topic={relatedTopic(offering)} />} />
      </main>
    </>
  );
}
