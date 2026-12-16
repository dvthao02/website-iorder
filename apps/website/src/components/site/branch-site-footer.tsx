import { ArrowLeft } from "lucide-react";

import type { BranchSiteId } from "@iorder/shared/server/shared/branch-site-paths";
import { getBranchNavigation, getBranchSiteFrame, getExternalLinks, getFooterConfig, getSiteProfile } from "@/lib/backend";
import { requireBranchSite } from "@/lib/branch-site";
import { SiteLink as Link } from "./site-link";
import { SiteFooter } from "./site-footer";
import { branchExternalLinks } from "@/lib/branch-external-links";

// Chân trang của một website nhánh: dùng lại giao diện chân trang chính, nhưng tên, logo, mô tả, hotline/email và menu là của nhánh
// (CMS › Website nhánh › Giao diện & điều hướng, menu chân trang của nhánh). Thông tin trống thì lấy từ Thông tin doanh nghiệp. Không có thanh toán và tải ứng dụng
// của iOrder; dòng cuối có liên kết quay về website iOrder.
export async function BranchSiteFooter({ siteId }: { siteId: BranchSiteId }) {
  const [site, frame, profile, navigation, externalLinks, footerConfig] = await Promise.all([requireBranchSite(siteId), getBranchSiteFrame(siteId), getSiteProfile(), getBranchNavigation(siteId, "footer"), getExternalLinks(), getFooterConfig()]);
  const branchProfile = profile ? {
    ...profile,
    companyName: frame.brandName,
    logoMediaId: frame.logoMediaId,
    hotline: frame.hotline ?? profile.hotline,
    // Có email riêng của nhánh thì chỉ hiện email đó.
    salesEmail: frame.email ?? profile.salesEmail,
    supportEmail: frame.email ? null : profile.supportEmail,
  } : { companyName: frame.brandName, legalName: null, taxCode: null, hotline: frame.hotline, supportEmail: null, salesEmail: frame.email, address: null, workingHours: null, logoMediaId: frame.logoMediaId };
  const config = { ...footerConfig, description: frame.description, showDescription: Boolean(frame.description), showNavigation: true, showBankAccounts: false, showAppDownloads: false, copyrightName: frame.copyrightName };
  const back = <p className="site-footer__copyright"><Link className="site-footer__back" href={frame.backUrl}><ArrowLeft aria-hidden="true" size={14} />{frame.backLabel}</Link></p>;
  return <SiteFooter config={config} extra={back} externalLinks={branchExternalLinks(externalLinks, frame)} homeHref={site.path} navigation={navigation ?? []} profile={branchProfile} seoDescription={null} />;
}
