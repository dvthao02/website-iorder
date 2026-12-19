import { notFound, redirect } from "next/navigation";

import { BranchSiteManager, type BranchAppearancePart, type BranchSiteTab } from "@/components/admin/branch-site-manager";
import { NavigationEditor } from "@/components/admin/navigation-editor";
import { PagesManager } from "@/components/admin/pages-manager";
import { hubTab } from "@/components/admin/site-hub";
import { requireAdminPermission } from "@/lib/admin-guard";
import { validPageSize } from "@/lib/admin-list-url";
import { branchSeoAdminHref } from "@/lib/branch-admin";
import { ensureBranchSites, getAdminNavigation, getAdminPagesPage, getAllAdminNavigation, getBranchSiteFrame, getBranchSiteStatuses, getPublishedNavigationTargets } from "@/lib/backend";
import { hasCmsPermission } from "@iorder/shared/server/auth/permissions";
import { navigationLocationSchema, type NavigationLocation } from "@iorder/shared/server/navigation/navigation.contract";
import { branchSiteFromParam } from "@iorder/shared/server/shared/branch-site-paths";

export const dynamic = "force-dynamic";

// Không có tab Tổng quan: mở màn chính của nhánh là Trang website.
const tabs: ReadonlyArray<{ value: BranchSiteTab }> = [{ value: "pages" }, { value: "appearance" }, { value: "settings" }];

const statuses = ["draft", "review", "scheduled", "published", "archived"] as const;
type ListStatus = (typeof statuses)[number];
const first = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] : value;

type BranchSiteQuery = { tab?: string | string[]; part?: string | string[]; location?: string | string[]; page?: string | string[]; pageSize?: string | string[]; query?: string | string[]; status?: string | string[]; sort?: string | string[]; dir?: string | string[] };
type BranchSite = NonNullable<ReturnType<typeof branchSiteFromParam>>;
type MenuData = [Awaited<ReturnType<typeof getAllAdminNavigation>>, Awaited<ReturnType<typeof getPublishedNavigationTargets>>];

// Giao diện & điều hướng của nhánh chia Header | Footer như website chính: ?part=header|footer, hoặc suy ra từ ?location=<mã>_footer.
function appearancePart(query: BranchSiteQuery, site: BranchSite): BranchAppearancePart {
  const location = navigationLocationSchema.safeParse(Array.isArray(query.location) ? query.location[0] : query.location);
  const partParam = Array.isArray(query.part) ? query.part[0] : query.part;
  if (partParam === "footer") return "footer";
  return partParam !== "header" && location.success && location.data === site.menus.footer ? "footer" : "header";
}

function menuEditorFor(menuData: MenuData | null, part: BranchAppearancePart, site: BranchSite) {
  const locations: NavigationLocation[] = [part === "footer" ? site.menus.footer : site.menus.header];
  return menuData ? <NavigationEditor compact headingLevel={2} locations={locations} emptyDescription={part === "footer" ? `Cột liên kết ở chân trang ${site.shortName} đang trống. Thêm các liên kết khách hay cần: giới thiệu, liên hệ, chính sách.` : `Đầu trang ${site.shortName} chưa có menu nên khách chỉ thấy logo. Thêm Trang chủ, Sản phẩm, Liên hệ để khách đi tiếp.`} menus={menuData[0]} targets={menuData[1]} title={part === "footer" ? `Menu chân trang ${site.shortName}` : `Menu đầu trang ${site.shortName}`} /> : null;
}

// Tab Trang website: bảng trang của nhánh theo bộ lọc trên URL.
async function branchPagesList(site: BranchSite, query: BranchSiteQuery) {
  const listStatus: ListStatus | undefined = statuses.find((value) => value === first(query.status));
  const sort = first(query.sort);
  const list = await getAdminPagesPage({ kind: site.id, page: first(query.page), pageSize: validPageSize(first(query.pageSize)), query: first(query.query), status: listStatus, sort: sort ?? "title", dir: sort ? first(query.dir) : "asc" });
  return <PagesManager counts={{ all: 0, standard: 0, listing: 0, custom: 0 }} headingLevel={2} initialQuery={first(query.query) ?? ""} initialStatus={listStatus ?? "all"} initialType={site.id} key={`${site.id}:${first(query.query) ?? ""}`} result={list} />;
}

// Màn chính của một website nhánh (/admin/branch-sites/ev…). Tab Trang website là bảng trang của nhánh (tìm, lọc, xuất bản hàng loạt) ngay tại đây;
// tab Cài đặt website mở thẳng SEO & xuất bản trang chủ nhánh khi đã có trang chủ. ?location=<menu của nhánh, vd. ev_header>: mở sẵn menu đó ở tab Giao diện & điều
// hướng (đường dẫn cũ /admin/menu?location=ev_… chuyển về đây).
export default async function BranchSitePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<BranchSiteQuery> }) {
  const administrator = await requireAdminPermission("settings.view");
  await ensureBranchSites();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const site = branchSiteFromParam(id);
  if (!site) notFound();
  // Nhánh đã xóa hẳn không còn màn quản lý: về Website nhánh (tạo lại ở đó).
  const status = (await getBranchSiteStatuses())[site.id];
  if (status === "deleted") redirect("/admin/branch-sites");
  const tab = hubTab(tabs, query.tab);
  const part = appearancePart(query, site);
  const menuData = tab === "appearance" && hasCmsPermission(administrator, "navigation.view") ? await Promise.all([getAllAdminNavigation(), getPublishedNavigationTargets()]) : null;
  const menuEditor = menuEditorFor(menuData, part, site);
  const [{ frame, version }, pages, header, footer] = await Promise.all([
    getBranchSiteFrame(site.id), getAdminPagesPage({ kind: site.id, pageSize: 100, sort: "title", dir: "asc" }), getAdminNavigation(site.menus.header), getAdminNavigation(site.menus.footer),
  ]);
  const count = (items: typeof header.items) => items.filter((item) => item.isEnabled).length;
  if (tab === "settings" && pages.items.some((page) => page.slug === site.homeSlug)) redirect(branchSeoAdminHref(site));
  const pagesList = tab === "pages" ? await branchPagesList(site, query) : null;
  return <BranchSiteManager pagesList={pagesList} disabled={status === "disabled"} initial={frame} initialVersion={version} key={`${site.id}-${part}`} menuCounts={{ header: count(header.items), footer: count(footer.items) }} menuEditor={menuEditor} pages={pages.items} part={part} siteId={site.id} tab={tab} targets={menuData?.[1] ?? []} />;
}
