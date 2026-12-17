import { BranchSiteCreateForm } from "@/components/admin/branch-site-create-form";
import { BranchSitesManager } from "@/components/admin/branch-sites-manager";
import { AdminNotice } from "@/components/admin/ui/admin-feedback";
import { AdminListHeader } from "@/components/admin/ui/admin-list-header";
import { AdminPage } from "@/components/admin/ui/admin-page";
import { requireAdminPermission } from "@/lib/admin-guard";
import { ensureBranchSites, getBranchSitesOverview } from "@/lib/backend";
import { hasCmsPermission } from "@iorder/shared/server/auth/permissions";

export const dynamic = "force-dynamic";

// Website nhánh (nút “+” cạnh tên nhóm trên thanh bên): thẻ từng nhánh (trạng thái, số liệu, bật/tắt, xóa hẳn) và biểu mẫu tạo nhánh mới.
export default async function BranchSitesPage() {
  const administrator = await requireAdminPermission("settings.view");
  const [overview] = await Promise.all([getBranchSitesOverview(), ensureBranchSites()]);
  const live = overview?.sites.filter((site) => site.status !== "deleted").length ?? 0;
  return <AdminPage>
    <AdminListHeader description={overview ? `${live} website nhánh nằm dưới iOrder.vn` : "Website con nằm dưới một đường dẫn của iOrder.vn"} title="Website nhánh" />
    {overview
      ? <BranchSitesManager initialVersion={overview.version} key={overview.version} lastBackupAt={overview.lastBackupAt} sites={overview.sites} />
      : <AdminNotice tone="error">Không tải được danh sách website nhánh. Thử tải lại trang sau ít phút.</AdminNotice>}
    {overview ? <BranchSiteCreateForm canCreate={hasCmsPermission(administrator, "settings.update")} existingIds={[...overview.sites.map((site) => site.id), ...overview.removedIds ?? []]} key={`new-${overview.version}`} version={overview.version} /> : null}
  </AdminPage>;
}
