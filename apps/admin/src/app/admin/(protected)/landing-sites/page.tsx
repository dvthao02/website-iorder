import { LandingSitesManager } from "@/components/admin/landing-sites-manager";
import { AdminListHeader } from "@/components/admin/ui/admin-list-header";
import { AdminPage } from "@/components/admin/ui/admin-page";
import { requireAdminPermission } from "@/lib/admin-guard";
import { getLandingSites } from "@/lib/backend";
import { hasCmsPermission } from "@iorder/shared/server/auth/permissions";

export const dynamic = "force-dynamic";

// Landing page (nút “+” cạnh tên nhóm trên thanh bên): danh sách landing chạy tên miền riêng và biểu mẫu thêm mới.
export default async function LandingSitesPage() {
  const administrator = await requireAdminPermission("settings.view");
  const sites = await getLandingSites();
  return <AdminPage>
    <AdminListHeader description={`${sites.length} landing page`} title="Landing page" />
    <LandingSitesManager canCreate={hasCmsPermission(administrator, "settings.update")} sites={sites} />
  </AdminPage>;
}
