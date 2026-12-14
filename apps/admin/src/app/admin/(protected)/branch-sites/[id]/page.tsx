import { notFound, redirect } from "next/navigation";

import { BranchSiteManager, type BranchSiteTab } from "@/components/admin/branch-site-manager";
import { NavigationEditor } from "@/components/admin/navigation-editor";
import { hubTab } from "@/components/admin/site-hub";
import { requireAdminPermission } from "@/lib/admin-guard";
import { ensureBranchSites, getAdminNavigation, getAdminPagesPage, getAllAdminNavigation, getBranchSiteFrame, getBranchSiteStatuses, getPublishedNavigationTargets } from "@/lib/backend";
import { hasCmsPermission } from "@iorder/shared/server/auth/permissions";
import { navigationLocationSchema, type NavigationLocation } from "@iorder/shared/server/navigation/navigation.contract";
import { branchSiteFromParam } from "@iorder/shared/server/shared/branch-site-paths";

export const dynamic = "force-dynamic";

// Không có tab Tổng quan: mở màn chính của nhánh là Trang website.
const tabs: ReadonlyArray<{ value: BranchSiteTab }> = [{ value: "pages" }, { value: "appearance" }, { value: "settings" }];

// Màn chính của một website nhánh (/admin/branch-sites/ev…). ?location=<menu của nhánh, vd. ev_header>: mở sẵn menu đó ở tab Giao diện & điều
// hướng (đường dẫn cũ /admin/menu?location=ev_… chuyển về đây).
export default async function BranchSitePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string | string[]; location?: string | string[] }> }) {
  const administrator = await requireAdminPermission("settings.view");
  await ensureBranchSites();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const site = branchSiteFromParam(id);
  if (!site) notFound();
  // Nhánh đã xóa hẳn không còn màn quản lý: về Website nhánh (tạo lại ở đó).
  const status = (await getBranchSiteStatuses())[site.id];
  if (status === "deleted") redirect("/admin/branch-sites");
  const tab = hubTab(tabs, query.tab);
  const location = navigationLocationSchema.safeParse(Array.isArray(query.location) ? query.location[0] : query.location);
  const locations: NavigationLocation[] = [site.menus.header, site.menus.footer];
  const menuData = tab === "appearance" && hasCmsPermission(administrator, "navigation.view") ? await Promise.all([getAllAdminNavigation(), getPublishedNavigationTargets()]) : null;
  const menuEditor = menuData ? <NavigationEditor headingLevel={2} initialLocation={location.success && locations.includes(location.data) ? location.data : undefined} locations={locations} menus={menuData[0]} targets={menuData[1]} title={`Menu website ${site.shortName}`} /> : null;
  const [{ frame, version }, pages, header, footer] = await Promise.all([
    getBranchSiteFrame(site.id), getAdminPagesPage({ kind: site.id, pageSize: 100, sort: "title", dir: "asc" }), getAdminNavigation(site.menus.header), getAdminNavigation(site.menus.footer),
  ]);
  const count = (items: typeof header.items) => items.filter((item) => item.isEnabled).length;
  return <BranchSiteManager disabled={status === "disabled"} initial={frame} initialVersion={version} key={site.id} menuCounts={{ header: count(header.items), footer: count(footer.items) }} menuEditor={menuEditor} pages={pages.items} siteId={site.id} tab={tab} />;
}
