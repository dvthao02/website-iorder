import type { Metadata, ResolvingMetadata } from "next";
import { notFound } from "next/navigation";
import type { BranchSiteId } from "@iorder/shared/server/shared/branch-site-paths";
import { requireBranchSite } from "@/lib/branch-site";
import { suggestPageSeoDescription } from "@iorder/shared/server/shared/seo";
import { ContentJsonLd } from "@/components/site/content-json-ld";
import { PageBlockRenderer } from "@/components/site/page-block-renderer";
import { getBranchSiteFrame, getPublishedPage } from "@/lib/backend";
import { getT } from "@/lib/messages";
import { contentMetadata } from "@/lib/page-metadata";
import { faqItemsOfBlocks } from "@/lib/structured-data";

export async function branchHomeMetadata(siteId: BranchSiteId, parent: ResolvingMetadata): Promise<Metadata> {
  const site = await requireBranchSite(siteId);
  const page = await getPublishedPage(site.homeSlug);
  if (!page) return { title: (await getT())("page.notFoundTitle") };
  return contentMetadata({ title: page.seoTitle || page.title, description: page.seoDescription || suggestPageSeoDescription(page.blocks), path: site.path, canonicalUrl: page.canonicalUrl, seo: page.seo }, parent);
}

// Trang chủ website nhánh: Trang CMS có slug bằng mã nhánh (vd. `ev`), bố cục như trang chủ chính (data-page="home"). Chưa xuất bản thì trả 404.
export async function BranchHomePage({ siteId }: { siteId: BranchSiteId }) {
  const site = await requireBranchSite(siteId);
  const [page, frame] = await Promise.all([getPublishedPage(site.homeSlug), getBranchSiteFrame(siteId)]);
  if (!page) notFound();
  return <>
    <ContentJsonLd seo={page.seo} title={page.title} description={page.seoDescription || suggestPageSeoDescription(page.blocks)} path={site.path} modifiedAt={page.updatedAt} faq={faqItemsOfBlocks(page.blocks)} crumbs={[{ name: "Trang chủ", path: "/" }, { name: page.title, path: site.path }]} />
    <main data-page="home" id="noi-dung"><PageBlockRenderer blocks={page.blocks} contact={{ hotline: frame.hotline, email: frame.email }} site={siteId} /></main>
  </>;
}
