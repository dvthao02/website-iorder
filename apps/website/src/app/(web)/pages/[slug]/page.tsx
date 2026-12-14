import { permanentRedirect } from "next/navigation";
import { getFixedWebsitePage } from "@iorder/shared/server/pages/pages.contract";
import { branchPagePath } from "@iorder/shared/server/shared/branch-site-paths";
import type { Metadata, ResolvingMetadata } from "next";
import { CmsStaticPage, cmsStaticMetadata } from "@/components/site/cms-static-page";
import { getBranchSiteList } from "@/lib/backend";
export const revalidate = 0;
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }, parent: ResolvingMetadata): Promise<Metadata> {
  return cmsStaticMetadata((await params).slug, parent);
}
export default async function ContentPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const fixedPage = getFixedWebsitePage(slug);
  if (fixedPage) permanentRedirect(fixedPage.publicPath);
  // Trang của website nhánh chỉ có một địa chỉ dưới /<mã> (và có header riêng); nạp danh sách nhánh trước, kể cả nhánh vừa tạo ở CMS.
  await getBranchSiteList();
  const branchPath = branchPagePath(slug);
  if (branchPath) permanentRedirect(branchPath);
  return <CmsStaticPage slug={slug} />;
}
