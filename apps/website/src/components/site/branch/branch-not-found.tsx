import { headers } from "next/headers";
import { SiteStatusMessage } from "@/components/site/site-status-message";
import { getBranchSite, getBranchSiteFrame, getPublishedPage } from "@/lib/backend";
import { branchSiteHeader } from "@/lib/branch-site";
import { getT } from "@/lib/messages";

// Không tìm thấy trang trong website nhánh: header và chân trang của nhánh do layout vẽ. Trang 404 không nhận params,
// nên mã nhánh lấy từ header proxy.ts gắn vào yêu cầu khi đưa /<mã>/… về route chung.
export async function BranchNotFound() {
  const id = (await headers()).get(branchSiteHeader);
  const [t, site] = await Promise.all([getT(), id ? getBranchSite(id) : null]);
  const [frame, homePage] = site ? await Promise.all([getBranchSiteFrame(site.id), getPublishedPage(site.homeSlug)]) : [null, undefined];
  // Nút “Về trang chủ”: trang chủ nhánh chưa xuất bản thì chính nó cũng là 404, nên đưa khách về website chính thay vì quay vòng lại trang lỗi.
  const homeHref = site && homePage ? site.path : frame?.backUrl ?? "/";
  // Liên hệ: nút nổi bật của nhánh (thường là trang liên hệ của nhánh), chưa đặt thì trang liên hệ chung.
  return <SiteStatusMessage contactHref={frame?.ctaUrl ?? "/contact"} homeHref={homeHref} description={t("status.notFound.description")} eyebrow={t("status.notFound.eyebrow")} title={t("status.notFound.title")} />;
}
