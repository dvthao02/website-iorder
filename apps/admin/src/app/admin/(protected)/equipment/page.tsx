import { AdminPage } from "@/components/admin/ui/admin-page";
import { requireAdminPermission } from "@/lib/admin-guard";
import { validPageSize } from "@/lib/admin-list-url";
import { redirect } from "next/navigation";

import { EquipmentManagerList } from "@/components/admin/equipment-manager-list";
import { ProductsSectionTabs } from "@/components/admin/products-section-tabs";
import { ensureBranchSites, getEquipmentPageWithGroups } from "@/lib/backend";
import { productSiteFromParam, siteOfSlug } from "@/lib/site-slug";

export const dynamic = "force-dynamic";

type Status = "draft" | "review" | "scheduled" | "published" | "archived";
const statuses = new Set<Status>(["draft", "review", "scheduled", "published", "archived"]);

export default async function EquipmentAdminPage({ searchParams }: { searchParams: Promise<{ create?: string; edit?: string; groupId?: string; site?: string; page?: string; pageSize?: string; query?: string; status?: string; tab?: string; sort?: string; dir?: string }> }) {
  const administrator = await requireAdminPermission("equipment.view");
  await ensureBranchSites();
  const params = await searchParams;
  if (params.create === "1") redirect("/admin/equipment/new");
  if (params.edit) redirect(`/admin/equipment/${encodeURIComponent(params.edit)}`);
  const status = params.status && statuses.has(params.status as Status) ? params.status as Status : undefined;
  const initialTab = params.tab === "groups" ? "groups" : "items";
  // ?site=<mã nhánh>: sản phẩm của website nhánh (vd. ?site=ev: thiết bị và nhóm có đường dẫn ev-…); không có thì chỉ thiết bị, nhóm của website chính.
  const site = productSiteFromParam(params.site);
  const { equipmentGroups: allGroups, result } = await getEquipmentPageWithGroups({ groupId: params.groupId, site: site ?? "main", page: params.page, pageSize: validPageSize(params.pageSize), query: params.query, status, sort: params.sort, dir: params.dir });
  const groups = allGroups.filter((group) => siteOfSlug(group.slug) === (site ?? "main"));
  // Website chính: Thiết bị và Nhóm thiết bị là tab của màn Sản phẩm; website nhánh giữ hàng tab riêng trong danh sách.
  return <AdminPage variant="flush">{site ? null : <ProductsSectionTabs actor={administrator} value={initialTab === "groups" ? "groups" : "equipment"} />}<EquipmentManagerList groups={groups} initialGroupId={params.groupId ?? "all"} initialQuery={params.query ?? ""} initialStatus={status ?? "all"} initialTab={initialTab} key={`${initialTab}:${site ?? ""}:${params.query ?? ""}`} result={result} site={site} /></AdminPage>;
}
