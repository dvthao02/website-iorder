import { requireAdminPermission } from "@/lib/admin-guard";
import { EquipmentGroupEditorDetail } from "@/components/admin/equipment-group-editor-detail";
import { ensureBranchSites, getEquipmentGroups } from "@/lib/backend";
import { productSiteFromParam, siteOfSlug } from "@/lib/site-slug";

export const dynamic = "force-dynamic";

export default async function EquipmentGroupsPage({ searchParams }: { searchParams: Promise<{ create?: string; edit?: string; site?: string }> }) {
  await requireAdminPermission("equipment.view");
  await ensureBranchSites();
  const params = await searchParams;
  const groups = await getEquipmentGroups();
  const group = params.edit ? groups.find((item) => item.id === params.edit) : undefined;
  // Nhóm có sẵn thuộc website theo đường dẫn; nhóm mới thuộc website nhánh khi mở từ đó (?site=<mã nhánh>, vd. ?site=ev).
  const site = group ? siteOfSlug(group.slug) : productSiteFromParam(params.site) ?? "main";
  return <main className="admin-editor-detail-page"><EquipmentGroupEditorDetail group={group} key={group?.id ?? "new"} site={site} /></main>;
}
