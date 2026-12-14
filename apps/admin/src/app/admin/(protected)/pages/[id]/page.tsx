import { requireAdminPermission } from "@/lib/admin-guard";
import { listingPageOwnerModules } from "@iorder/shared/server/pages/pages.contract";
import { notFound } from "next/navigation";

import { PageEditorDetail } from "@/components/admin/page-editor-detail";
import { ensureBranchSites, getAdminPageById } from "@/lib/backend";
import { editorFrom } from "@/lib/editor-context";

export const dynamic = "force-dynamic";

// ?from=products|ev: mở từ màn Sản phẩm hoặc iOrder EV, thanh vị trí và nút đóng quay về đó.
export default async function PageEditor({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ from?: string | string[] }> }) {
  await requireAdminPermission(["pages.view", ...listingPageOwnerModules.map((module) => `${module}.view` as const)]);
  await ensureBranchSites();
  const { id } = await params;
  const from = editorFrom((await searchParams).from);
  const page = await getAdminPageById(id);
  if (!page) notFound();
  return <main className="admin-editor-detail-page"><PageEditorDetail from={from} key={`${page.id}:${page.draftVersion}`} page={page} /></main>;
}
