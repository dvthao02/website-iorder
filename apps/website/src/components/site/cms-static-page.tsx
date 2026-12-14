import type { Metadata, ResolvingMetadata } from "next";
import { getFixedWebsitePage } from "@iorder/shared/server/pages/pages.contract";
import { contentMetadata } from "@/lib/page-metadata";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/site/site-header";
import { PageBlockRenderer } from "@/components/site/page-block-renderer";
import { ContentJsonLd } from "@/components/site/content-json-ld";
import { staticPageProfile, staticPageSections } from "@iorder/shared/server/pages/static-page-layout";
import { resolveBlockFrames } from "@iorder/shared/server/pages/block-layout";
import { Container, SectionHeading } from "@/components/ui";
import { StaticPageNavigation } from "./static-page-navigation";
import { getBranchSiteFrame, getPublishedPage } from "@/lib/backend";
import { pagePublicPath } from "@iorder/shared/server/shared/content-paths";
import { branchOfPageSlug } from "@iorder/shared/server/shared/branch-site-paths";
import { suggestPageSeoDescription } from "@iorder/shared/server/shared/seo";
import { faqItemsOfBlocks, webPageKindOf } from "@/lib/structured-data";
import { getT } from "@/lib/messages";
import { sectionLabelKey } from "@/lib/static-section-labels";

// Metadata cho trang quản lý trong CMS (trang hệ thống hoặc /pages/{slug}).
export async function cmsStaticMetadata(slug: string, parent: ResolvingMetadata): Promise<Metadata> {
  const page = await getPublishedPage(slug);
  if (!page) return { title: (await getT())("page.notFoundTitle") };
  return contentMetadata({ title: page.seoTitle || page.title, description: page.seoDescription || suggestPageSeoDescription(page.blocks), path: pagePublicPath(slug), canonicalUrl: page.canonicalUrl, seo: page.seo }, parent);
}
// Trang quản lý trong CMS (giới thiệu, liên hệ, điều khoản, chính sách, hỗ trợ từ xa, /pages/{slug}): các khối CMS
// và dữ liệu cấu trúc breadcrumb "Trang chủ › tên trang" cho Google. Trang con của website nhánh (vd. /ev/…) không có header chính
// (layout nhánh tự vẽ header riêng) và breadcrumb đi qua trang chủ nhánh.
export async function CmsStaticPage({ slug }: { slug: string }) {
  const page = await getPublishedPage(slug);
  if (!page) notFound();
  const path = pagePublicPath(slug);
  const branch = branchOfPageSlug(slug);
  const frame = branch ? await getBranchSiteFrame(branch.id) : null;
  const branchParent = branch && frame ? [{ name: frame.brandName, path: branch.path }] : [];
  // Biểu mẫu liên hệ trong trang nhánh hiện hotline/email riêng của nhánh (trống thì dùng thông tin doanh nghiệp).
  const contact = frame ? { hotline: frame.hotline, email: frame.email } : null;
  const profile = staticPageProfile(slug, page.template);
  const enabled = page.blocks.filter(block => block.isEnabled);
  const intro = enabled[0]?.type === "hero" ? enabled[0] : undefined;
  const body = intro ? enabled.slice(1) : enabled;
  const t = await getT();
  const navigation = staticPageSections(body, type => t(sectionLabelKey(type)));
  const previous = intro ? resolveBlockFrames([intro])[0].tone : "white";
  const crumbs = [...branchParent, { name: page.title, path }];
  return <>{branch ? null : <SiteHeader />}<ContentJsonLd seo={page.seo} title={page.title} description={page.seoDescription || suggestPageSeoDescription(page.blocks)} path={path} kind={webPageKindOf(slug, getFixedWebsitePage(slug)?.kind)} modifiedAt={page.updatedAt} faq={faqItemsOfBlocks(page.blocks)} crumbs={[{ name: "Trang chủ", path: "/" }, ...crumbs]} /><main className="static-page" data-static-profile={profile} data-testid="static-page" id="noi-dung">{intro ? <PageBlockRenderer blocks={[intro]} contact={contact} site={branch?.id ?? "main"} /> : <header className="static-page-title" data-testid="static-page-title"><Container><SectionHeading align="left" level="h1" title={page.title} /></Container></header>}<StaticPageNavigation crumbs={crumbs} sections={navigation.sections} /><PageBlockRenderer blocks={body} contact={contact} site={branch?.id ?? "main"} previous={previous} sectionIds={navigation.sectionIds} staticPage={profile} /></main></>;
}
