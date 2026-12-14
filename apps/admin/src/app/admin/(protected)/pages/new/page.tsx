import { requireAdminPermission } from "@/lib/admin-guard";
import { PageEditorDetail } from "@/components/admin/page-editor-detail";
import { branchSiteFromParam } from "@iorder/shared/server/shared/branch-site-paths";
import { ensureBranchSites } from "@/lib/backend";

// ?site=<mã nhánh>: tạo trang cho website nhánh (vd. ?site=ev: đường dẫn tự có tiền tố ev-, trang nằm dưới /ev); thêm &home=1 là trang chủ của nhánh (/ev).
export default async function NewPageEditor({ searchParams }: { searchParams: Promise<{ site?: string | string[]; home?: string | string[] }> }) {
  await requireAdminPermission("pages.create");
  await ensureBranchSites();
  const query = await searchParams;
  const branch = branchSiteFromParam(query.site);
  return <main className="admin-editor-detail-page"><PageEditorDetail branch={branch?.id} from={branch?.id} home={query.home === "1"} /></main>;
}
