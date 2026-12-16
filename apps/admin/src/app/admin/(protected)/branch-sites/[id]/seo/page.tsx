import { notFound } from "next/navigation";

import { PageEditorDetail } from "@/components/admin/page-editor-detail";
import { requireAdminPermission } from "@/lib/admin-guard";
import { branchSiteFromParam } from "@iorder/shared/server/shared/branch-site-paths";

import { getBranchHomePage } from "../branch-home-page";
import { ensureBranchSites } from "@/lib/backend";

export const dynamic = "force-dynamic";

// Website nhánh › <nhánh> › SEO: trang chủ của nhánh (vd. /ev) mở sẵn tab Xuất bản & SEO (tiêu đề, mô tả trên Google, ảnh chia sẻ).
// SEO của từng trang con sửa ở chính trang đó (Trang website của nhánh).
export default async function BranchSeoEditor({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPermission("pages.view");
  await ensureBranchSites();
  const site = branchSiteFromParam((await params).id);
  if (!site) notFound();
  const page = await getBranchHomePage(site);
  if (!page) notFound();
  return <main className="admin-editor-detail-page"><PageEditorDetail from={site.id} initialView="publish" section="settings" key={`${page.id}:${page.draftVersion}:seo`} page={page} /></main>;
}
