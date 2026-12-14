import { AppWindow, FolderTree, Lightbulb, Package, Plus } from "lucide-react";

import { SiteHubList, SiteHubShortcuts, SiteHubStats, SiteHubTabs, hubTab, type SiteHubRow } from "@/components/admin/site-hub";
import { AdminButton } from "@/components/admin/ui/admin-button";
import { AdminListHeader } from "@/components/admin/ui/admin-list-header";
import { AdminPage } from "@/components/admin/ui/admin-page";
import { requireAdminPermission } from "@/lib/admin-guard";
import { ensureBranchSites, getAdminOfferingsPage, getAdminSystemPageBySlug, getEquipment, getEquipmentGroups } from "@/lib/backend";
import { productsHubHref, withEditorFrom } from "@/lib/editor-context";
import { hasCmsPermission } from "@iorder/shared/server/auth/permissions";
import { siteOfSlug } from "@/lib/site-slug";

export const dynamic = "force-dynamic";

const tabs = [
  { value: "overview", label: "Tổng quan" },
  { value: "categories", label: "Danh mục" },
  { value: "settings", label: "Cấu hình" },
] as const;

// Website iOrder.vn › Trang website › Sản phẩm (cấp 3 trên thanh bên). Cấp 4 là tab: Tổng quan | Danh mục | Cấu hình. Tab Danh mục liệt kê
// trang danh mục (cấp 5: Phần mềm iOrder /software, Giải pháp /solutions, Thiết bị /equipment); bấm tên mở màn sửa riêng của trang đó với
// ?from=products để thanh vị trí "Trang website › Sản phẩm" và nút đóng quay lại tab này. Sản phẩm EV quản lý ở website nhánh iOrder EV.
export default async function ProductsHubPage({ searchParams }: { searchParams: Promise<{ tab?: string | string[] }> }) {
  const administrator = await requireAdminPermission(["offerings.view", "equipment.view"]);
  await ensureBranchSites();
  const tab = hubTab(tabs, (await searchParams).tab);
  const canOfferings = hasCmsPermission(administrator, "offerings.view");
  const canEquipment = hasCmsPermission(administrator, "equipment.view");
  const canPages = hasCmsPermission(administrator, "pages.view");
  const offeringCount = async (type: "software" | "solution") => {
    if (!canOfferings) return null;
    const [all, published] = await Promise.all([getAdminOfferingsPage({ type, pageSize: 5 }), getAdminOfferingsPage({ type, status: "published", pageSize: 5 })]);
    return { total: all.total, published: published.total };
  };
  const [software, solution, equipment, groups] = await Promise.all([
    offeringCount("software"),
    offeringCount("solution"),
    canEquipment ? getEquipment().then((items) => items.filter((item) => siteOfSlug(item.slug) === "main")) : Promise.resolve(null),
    canEquipment ? getEquipmentGroups().then((items) => items.filter((group) => siteOfSlug(group.slug) === "main")) : Promise.resolve(null),
  ]);
  const equipmentCount = equipment ? { total: equipment.length, published: equipment.filter((item) => item.status === "published").length } : null;
  const countText = (count: { total: number; published: number }, unit: string) => `${count.total} ${unit} · ${count.published} đã đăng`;
  const categories = [
    { key: "software", slug: "listing-software", label: "Phần mềm iOrder", path: "/software", icon: AppWindow, count: software, unit: "phần mềm", manage: "/admin/products?type=software" },
    { key: "solution", slug: "listing-solution", label: "Giải pháp", path: "/solutions", icon: Lightbulb, count: solution, unit: "giải pháp", manage: "/admin/products?type=solution" },
    { key: "equipment", slug: "listing-equipment", label: "Thiết bị", path: "/equipment", icon: Package, count: equipmentCount, unit: "thiết bị", manage: "/admin/equipment" },
  ].filter((category) => category.count);

  const header = <AdminListHeader description="Phần mềm, giải pháp và thiết bị của website chính" title="Sản phẩm" />;
  const tabBar = <SiteHubTabs basePath={productsHubHref} label="Các phần của Sản phẩm" tabs={tabs} value={tab} />;

  if (tab === "categories") {
    const rows = await Promise.all(categories.map(async (category): Promise<SiteHubRow> => {
      const page = canPages ? await getAdminSystemPageBySlug(category.slug) : null;
      return {
        key: category.key, label: category.label, path: category.path, icon: category.icon, status: page?.status,
        href: page ? withEditorFrom(`/admin/pages/${page.id}`, "products") : undefined,
        meta: category.count ? countText(category.count, category.unit) : undefined,
        actions: <AdminButton href={category.manage} size="sm" variant="secondary">{`Quản lý ${category.unit}`}</AdminButton>,
      };
    }));
    return <AdminPage>{header}{tabBar}
      <SiteHubList empty="Bạn chưa có quyền xem danh mục sản phẩm nào." hint="Bấm tên danh mục để sửa trang danh mục đó (tiêu đề, phần mở đầu, SEO, xuất bản). Từng sản phẩm thêm, sửa ở nút Quản lý." rows={rows} title="Danh mục sản phẩm" />
    </AdminPage>;
  }

  if (tab === "settings") {
    const counts = new Map<string, number>();
    equipment?.forEach((item) => counts.set(item.groupId, (counts.get(item.groupId) ?? 0) + 1));
    const canCreateGroup = hasCmsPermission(administrator, "equipment.create");
    const rows = (groups ?? []).map((group): SiteHubRow => ({
      key: group.id, label: group.name, icon: FolderTree, href: `/admin/equipment/groups?edit=${group.id}`,
      meta: `${counts.get(group.id) ?? 0} thiết bị · thứ tự ${group.sortOrder}${group.isEnabled ? "" : " · đang ẩn"}`,
    }));
    return <AdminPage>{header}{tabBar}
      {groups ? <SiteHubList actions={canCreateGroup ? <AdminButton href="/admin/equipment/groups?create=1" leadingIcon={<Plus aria-hidden="true" size={16} />} size="sm">Thêm nhóm</AdminButton> : null} empty="Chưa có nhóm thiết bị." hint="Nhóm chia thiết bị thành từng mục trên trang Thiết bị; thứ tự nhỏ đứng trước. Phần mềm và giải pháp xếp theo thứ tự đặt trong từng mục." rows={rows} title="Nhóm thiết bị" /> : <p className="admin-help">Cấu hình sản phẩm hiện chỉ có nhóm thiết bị, cần quyền xem thiết bị.</p>}
    </AdminPage>;
  }

  return <AdminPage>{header}{tabBar}
    <SiteHubStats items={[
      ...categories.map((category) => ({ label: category.label, icon: category.icon, value: String(category.count?.total ?? 0), note: `${category.count?.published ?? 0} đã đăng · ${category.path}`, href: category.manage })),
      ...(groups ? [{ label: "Nhóm thiết bị", icon: FolderTree, value: String(groups.length), note: "Tab Cấu hình", href: `${productsHubHref}?tab=settings` }] : []),
    ]} />
    <SiteHubShortcuts items={[
      { label: "Danh mục", href: `${productsHubHref}?tab=categories`, description: "Trang Phần mềm iOrder, Giải pháp, Thiết bị", icon: AppWindow },
      { label: "Cấu hình", href: `${productsHubHref}?tab=settings`, description: "Nhóm thiết bị trên trang Thiết bị", icon: FolderTree },
    ]} />
    <p className="admin-help">Sản phẩm EV quản lý riêng ở Website nhánh › iOrder EV. Mỗi sản phẩm có màn sửa, đường dẫn và trạng thái xuất bản riêng.</p>
  </AdminPage>;
}
