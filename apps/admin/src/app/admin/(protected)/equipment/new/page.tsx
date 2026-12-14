import { requireAdminPermission } from "@/lib/admin-guard";
import { EquipmentEditorDetail } from "@/components/admin/equipment-editor-detail";
import { ensureBranchSites, getEquipmentGroups } from "@/lib/backend";
import { productSiteFromParam, siteOfSlug } from "@/lib/site-slug";

// ?site=<mã nhánh>: thêm sản phẩm cho website nhánh, đường dẫn tự sinh có tiền tố của nhánh (vd. ?site=ev: `ev-…`, trang chi tiết ở /ev/products/…).
export default async function NewEquipmentPage({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  await requireAdminPermission("equipment.create");
  await ensureBranchSites();
  const [groups, params] = await Promise.all([getEquipmentGroups(), searchParams]);
  const branch = productSiteFromParam(params.site);
  const site = branch ?? "main";
  // Nhóm của đúng website: sản phẩm của nhánh chọn danh mục của nhánh, thiết bị website chính chọn nhóm của website chính.
  return <main className="admin-editor-detail-page"><EquipmentEditorDetail from={branch} groups={groups.filter((group) => siteOfSlug(group.slug) === site)} site={site} /></main>;
}
