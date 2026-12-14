import type { ResolvingMetadata } from "next";
import { branchPageSlug, type BranchSiteId } from "@iorder/shared/server/shared/branch-site-paths";
import { CmsStaticPage, cmsStaticMetadata } from "@/components/site/cms-static-page";
import { requireBranchSite } from "@/lib/branch-site";

// Trang con của website nhánh: /ev/gioi-thieu là Trang CMS slug `ev-gioi-thieu` (tiền tố của nhánh + đoạn cuối địa chỉ).
export async function branchSubPageMetadata(siteId: BranchSiteId, segment: string, parent: ResolvingMetadata) {
  return cmsStaticMetadata(branchPageSlug(await requireBranchSite(siteId), segment), parent);
}

export async function BranchSubPage({ segment, siteId }: { segment: string; siteId: BranchSiteId }) {
  return <CmsStaticPage slug={branchPageSlug(await requireBranchSite(siteId), segment)} />;
}
