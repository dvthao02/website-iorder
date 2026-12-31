import type { ListingPageSlug } from "@iorder/shared/server/pages/pages.contract";

import { listingPageModuleHref, listingPageModuleLabel } from "./listing-pages";

// Ngữ cảnh của màn sửa: mở từ màn chính của một mục (Sản phẩm) thì địa chỉ có `?from=`, để thanh vị trí
// (Trang website › Sản phẩm › Phần mềm iOrder) và nút đóng quay về đúng tab đã mở; không có thì về danh sách quen thuộc của loại đó.

export type EditorFrom = "products";
/** Cấp không có `href` chỉ để đọc (nhóm trên thanh bên, không có màn riêng). */
export type EditorCrumb = { label: string; href?: string };

export function editorFrom(raw: string | string[] | undefined): EditorFrom | undefined {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value === "products" ? value : undefined;
}

/** Thêm `from` vào đường dẫn màn sửa (giữ query sẵn có). */
export function withEditorFrom(href: string, from: EditorFrom) {
  return `${href}${href.includes("?") ? "&" : "?"}from=${from}`;
}

const websiteCrumb: EditorCrumb = { label: "Trang website" };
export const productsHubHref = "/admin/website/products";
const productsCrumb: EditorCrumb = { label: "Sản phẩm", href: productsHubHref };

/** Màn sửa Trang CMS: trang danh mục mở từ Sản phẩm về đúng tab đã mở, còn lại theo loại trang. */
export function pageEditorContext(input: { from?: EditorFrom; slug?: string; title?: string; listingSlug?: ListingPageSlug | null }): { crumbs: EditorCrumb[]; back: string } {
  if (input.from === "products") {
    if (!input.listingSlug) return { crumbs: [websiteCrumb, productsCrumb], back: productsHubHref };
    const list = listingPageModuleHref[input.listingSlug];
    return { crumbs: [websiteCrumb, productsCrumb, { label: listingPageModuleLabel[input.listingSlug], href: list }], back: list };
  }
  if (input.listingSlug) return { crumbs: [websiteCrumb, { label: listingPageModuleLabel[input.listingSlug], href: listingPageModuleHref[input.listingSlug] }], back: listingPageModuleHref[input.listingSlug] };
  if (input.slug === "home") return { crumbs: [websiteCrumb], back: "/admin" };
  return { crumbs: [websiteCrumb, { label: "Trang nội dung", href: "/admin/pages" }], back: "/admin/pages" };
}

/** Màn sửa thiết bị: Trang website › Sản phẩm › Thiết bị. */
export function equipmentEditorContext(): { crumbs: EditorCrumb[]; back: string } {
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
