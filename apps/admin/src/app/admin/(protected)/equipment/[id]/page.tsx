import { requireAdminPermission } from "@/lib/admin-guard";
import { notFound } from "next/navigation";
import { EquipmentEditorDetail } from "@/components/admin/equipment-editor-detail";
import { ensureBranchSites, getEquipmentById, getEquipmentGroups } from "@/lib/backend";
import { siteOfSlug } from "@/lib/site-slug";

// Sản phẩm của website nhánh (đường dẫn mang tiền tố nhánh, vd. ev-…) luôn mở trong ngữ cảnh nhánh đó và chỉ chọn danh mục của nhánh; thiết bị website chính chỉ chọn nhóm của website chính.
export default async function EquipmentDetailPage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPermission("equipment.view");
  await ensureBranchSites();
  const { id } = await params;
  const [groups, item] = await Promise.all([getEquipmentGroups(), getEquipmentById(id)]);
  if (!item) notFound();
  const site = siteOfSlug(item.slug);
  return <main className="admin-editor-detail-page"><EquipmentEditorDetail from={site === "main" ? undefined : site} groups={groups.filter((group) => siteOfSlug(group.slug) === site || group.id === item.groupId)} item={item} site={site} /></main>;
}
