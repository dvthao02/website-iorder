import type { ListingPageSlug } from "@iorder/shared/server/pages/pages.contract";
import { branchSiteFromParam, type BranchSite, type BranchSiteId } from "@iorder/shared/server/shared/branch-site-paths";

import { branchAdminHref, branchProductsAdminHref } from "./branch-admin";
import { listingPageModuleHref, listingPageModuleLabel } from "./listing-pages";

// Ngữ cảnh của màn sửa: mở từ màn chính của một mục (Sản phẩm, một website nhánh như iOrder EV) thì địa chỉ có `?from=`, để thanh vị trí
// (Trang website › Sản phẩm › Phần mềm iOrder) và nút đóng quay về đúng tab đã mở; không có thì về danh sách quen thuộc của loại đó.

/** "products" hoặc mã website nhánh (vd. "ev"). */
export type EditorFrom = "products" | BranchSiteId;
/** Cấp không có `href` chỉ để đọc (nhóm trên thanh bên, không có màn riêng). */
export type EditorCrumb = { label: string; href?: string };

export function editorFrom(raw: string | string[] | undefined): EditorFrom | undefined {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value === "products" ? value : branchSiteFromParam(value)?.id;
}

/** Thêm `from` vào đường dẫn màn sửa (giữ query sẵn có). */
export function withEditorFrom(href: string, from: EditorFrom) {
  return `${href}${href.includes("?") ? "&" : "?"}from=${from}`;
}

const websiteCrumb: EditorCrumb = { label: "Trang website" };
export const productsHubHref = "/admin/website/products";
const productsCrumb: EditorCrumb = { label: "Sản phẩm", href: productsHubHref };
const branchCrumb = (site: BranchSite): EditorCrumb => ({ label: site.name, href: branchAdminHref(site) });

/** Màn sửa Trang CMS: trang danh mục mở từ Sản phẩm về đúng tab đã mở, trang của nhánh mở từ nhánh đó, còn lại theo loại trang. */
export function pageEditorContext(input: { from?: EditorFrom; slug?: string; title?: string; listingSlug?: ListingPageSlug | null; branch?: BranchSite; section?: "settings" }): { crumbs: EditorCrumb[]; back: string } {
  if (input.from === "products") {
    if (!input.listingSlug) return { crumbs: [websiteCrumb, productsCrumb], back: productsHubHref };
    const list = listingPageModuleHref[input.listingSlug];
    return { crumbs: [websiteCrumb, productsCrumb, { label: listingPageModuleLabel[input.listingSlug], href: list }], back: list };
  }
  // Trang của nhánh luôn thuộc nhánh đó, kể cả khi mở thẳng (tìm kiếm, liên kết cũ không có ?from=).
  const branch = input.branch ?? branchSiteFromParam(input.from);
  if (branch) {
    // Cài đặt website của nhánh là SEO & xuất bản trang chủ nhánh: thanh vị trí ghi đúng mục đã bấm trên thanh bên.
    if (input.section === "settings") return { crumbs: [branchCrumb(branch), { label: "Cài đặt website" }], back: branchAdminHref(branch) };
    const pages = { label: "Trang website", href: branchAdminHref(branch, "pages") };
    // Trang chủ mang đúng tên website: không lặp tên nhánh ở thanh vị trí (tiêu đề trang đã là tên đó), nhánh hiện qua nhóm “Website nhánh”.
    const isHome = input.slug === branch.homeSlug && input.title?.trim() === branch.name;
    return { crumbs: isHome ? [{ label: "Website nhánh", href: "/admin/branch-sites" }, pages] : [branchCrumb(branch), pages], back: pages.href };
  }
  if (input.listingSlug) return { crumbs: [websiteCrumb, { label: listingPageModuleLabel[input.listingSlug], href: listingPageModuleHref[input.listingSlug] }], back: listingPageModuleHref[input.listingSlug] };
  if (input.slug === "home") return { crumbs: [websiteCrumb], back: "/admin" };
  return { crumbs: [websiteCrumb, { label: "Trang nội dung", href: "/admin/pages" }], back: "/admin/pages" };
}

/** Màn sửa thiết bị: sản phẩm của nhánh mở từ nhánh về danh sách sản phẩm của nhánh; thiết bị website chính về Sản phẩm › Thiết bị. */
export function equipmentEditorContext(from?: EditorFrom): { crumbs: EditorCrumb[]; back: string } {
  const branch = branchSiteFromParam(from);
  if (branch) return { crumbs: [branchCrumb(branch), { label: `Sản phẩm ${branch.shortName}`, href: branchProductsAdminHref(branch) }], back: branchProductsAdminHref(branch) };
  return { crumbs: [websiteCrumb, productsCrumb, { label: "Thiết bị", href: "/admin/equipment" }], back: "/admin/equipment" };
}

/** Màn soạn bài: Trang website › Tin tức hoặc Hướng dẫn sử dụng, bấm được để về đúng danh sách đã mở. */
export function postEditorCrumbs(type: string | undefined, listHref: string): EditorCrumb[] {
  return [websiteCrumb, { label: type === "guide" ? "Hướng dẫn sử dụng" : "Tin tức", href: listHref }];
}

/** Màn sửa phần mềm/giải pháp: Trang website › Sản phẩm › Phần mềm (danh sách theo loại). */
export function offeringEditorCrumbs(type: "software" | "solution", listHref: string): EditorCrumb[] {
  return [websiteCrumb, productsCrumb, { label: type === "software" ? "Phần mềm iOrder" : "Giải pháp", href: listHref }];
}
