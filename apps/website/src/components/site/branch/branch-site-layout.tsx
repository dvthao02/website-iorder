import type { ReactNode } from "react";
import { draftMode } from "next/headers";
import { permanentRedirect, redirect } from "next/navigation";
import type { BranchSiteId } from "@iorder/shared/server/shared/branch-site-paths";
import { getBranchSiteFrame, getBranchSiteStatus, getExternalLinks, getSiteProfile } from "@/lib/backend";
import { BuilderPreviewBridge } from "@/components/site/builder-preview-bridge";
import { BranchSiteFooter } from "@/components/site/branch-site-footer";
import { BranchSiteHeader } from "@/components/site/branch-site-header";
import { FloatingActions } from "@/components/site/floating-actions";
import { PreviewBanner } from "@/components/site/preview-banner";
import { getBuilderPreviewContext } from "@/lib/builder-preview";
import { requireBranchSite } from "@/lib/branch-site";
import { branchExternalLinks } from "@/lib/branch-external-links";

// Khung riêng của một website nhánh (vd. /ev): header, chân trang và nút liên hệ nổi lấy từ CMS › Website nhánh › Giao diện & điều hướng,
// không dùng header/chân trang và cửa sổ tư vấn của website chính. Nội dung từng trang là Trang CMS có slug bằng mã nhánh (trang chủ)
// hoặc mang tiền tố của nhánh (trang con, vd. `ev-…`).
export async function BranchSiteLayout({ children, siteId }: { children: ReactNode; siteId: BranchSiteId }) {
  await requireBranchSite(siteId);
  const [frame, profile, externalLinks, draft, builder, status] = await Promise.all([getBranchSiteFrame(siteId), getSiteProfile(), getExternalLinks(), draftMode(), getBuilderPreviewContext(), getBranchSiteStatus(siteId)]);
  // Nhánh đang tắt (CMS › Website nhánh): khách được đưa về trang chủ iOrder.vn (tạm thời, 307); đã xóa hẳn thì 308. Người vận hành đang xem
  // trước bản nháp hoặc dựng trang vẫn thấy website nhánh để chuẩn bị trước khi bật lại.
  if (status !== "active" && !draft.isEnabled && !builder) {
    if (status === "deleted") permanentRedirect("/");
    redirect("/");
  }
  const links = branchExternalLinks(externalLinks, frame);
  return <div className="site-shell" data-site={siteId}>
    {builder ? <BuilderPreviewBridge parentOrigin={builder.parentOrigin} /> : null}
    {draft.isEnabled ? <PreviewBanner /> : null}
    <BranchSiteHeader siteId={siteId} />
    {children}
    <BranchSiteFooter siteId={siteId} />
    {frame.showFloatingActions === false ? null : <FloatingActions email={frame.email ?? profile?.supportEmail ?? profile?.salesEmail ?? null} facebook={links?.facebook ?? null} hotline={frame.hotline ?? profile?.hotline ?? null} zalo={links?.zalo ?? null} />}
  </div>;
}
