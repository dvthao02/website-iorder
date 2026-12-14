import type { BranchSiteConfig } from "@iorder/shared/server/shared/branch-site-paths";

// Địa chỉ các màn CMS của một website nhánh. Màn chính /admin/branch-sites/<mã> có các phần ?tab=pages|appearance|settings; trang và sản phẩm
// của nhánh dùng màn chung đã lọc theo nhánh (?type=<mã> ở Trang nội dung, ?site=<mã> ở Thiết bị) và mở màn sửa với ?from=<mã>.

export type BranchAdminTab = "pages" | "appearance" | "settings";

export const branchAdminHref = (site: Pick<BranchSiteConfig, "id">, tab?: BranchAdminTab) => `/admin/branch-sites/${site.id}${tab ? `?tab=${tab}` : ""}`;
export const branchSeoAdminHref = (site: Pick<BranchSiteConfig, "id">) => `/admin/branch-sites/${site.id}/seo`;
export const branchPagesListHref = (site: Pick<BranchSiteConfig, "id">) => `/admin/pages?type=${site.id}`;
export const branchNewPageHref = (site: Pick<BranchSiteConfig, "id">, home = false) => `/admin/pages/new?site=${site.id}${home ? "&home=1" : ""}`;
export const branchProductsAdminHref = (site: Pick<BranchSiteConfig, "id">, tab?: "groups") => `/admin/equipment?site=${site.id}${tab ? `&tab=${tab}` : ""}`;
