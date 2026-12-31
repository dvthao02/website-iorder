import { AdminPage } from "@/components/admin/ui/admin-page";
import { requireAdminPermission } from "@/lib/admin-guard";
import { validPageSize } from "@/lib/admin-list-url";
import { redirect } from "next/navigation";

import { EquipmentManagerList } from "@/components/admin/equipment-manager-list";
import { ProductsSectionTabs } from "@/components/admin/products-section-tabs";
import { getEquipmentPageWithGroups } from "@/lib/backend";

export const dynamic = "force-dynamic";

type Status = "draft" | "review" | "scheduled" | "published" | "archived";
const statuses = new Set<Status>(["draft", "review", "scheduled", "published", "archived"]);

export default async function EquipmentAdminPage({ searchParams }: { searchParams: Promise<{ create?: string; edit?: string; groupId?: string; page?: string; pageSize?: string; query?: string; status?: string; tab?: string; sort?: string; dir?: string }> }) {
  const administrator = await requireAdminPermission("equipment.view");
  const params = await searchParams;
  if (params.create === "1") redirect("/admin/equipment/new");
  if (params.edit) redirect(`/admin/equipment/${encodeURIComponent(params.edit)}`);
  const status = params.status && statuses.has(params.status as Status) ? params.status as Status : undefined;
  const initialTab = params.tab === "groups" ? "groups" : "items";
  const { equipmentGroups: groups, result } = await getEquipmentPageWithGroups({ groupId: params.groupId, page: params.page, pageSize: validPageSize(params.pageSize), query: params.query, status, sort: params.sort, dir: params.dir });
  // Thiết bị và Nhóm thiết bị là hai tab của màn Sản phẩm.
  return <AdminPage variant="flush"><ProductsSectionTabs actor={administrator} value={initialTab === "groups" ? "groups" : "equipment"} /><EquipmentManagerList groups={groups} initialGroupId={params.groupId ?? "all"} initialQuery={params.query ?? ""} initialStatus={status ?? "all"} initialTab={initialTab} key={`${initialTab}:${params.query ?? ""}`} result={result} /></AdminPage>;
}
