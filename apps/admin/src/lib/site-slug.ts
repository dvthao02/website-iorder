import { branchOfEquipmentSlug, branchSiteConfig, findBranchSite, listBranchSites, type BranchSiteId } from "@iorder/shared/server/shared/branch-site-paths";

// Thiết bị và nhóm thiết bị thuộc website nào là do đường dẫn: mang tiền tố của một website nhánh có sản phẩm (vd. `ev-…` của iOrder EV,
// /ev/products) thì thuộc nhánh đó, còn lại thuộc website chính (/equipment). Màn sửa giữ đường dẫn đúng website đang mở để sản phẩm/danh mục
// không nhảy sang website kia khi đổi đường dẫn.

export type ContentSite = "main" | BranchSiteId;

export const siteOfSlug = (slug: string): ContentSite => branchOfEquipmentSlug(slug)?.id ?? "main";

/** Đưa đường dẫn về đúng website: thêm tiền tố của nhánh, hoặc bỏ tiền tố nhánh khi là website chính. */
export function slugForSite(slug: string, site: ContentSite, max = 180) {
  if (site !== "main") {
    const branch = branchSiteConfig(site);
    return siteOfSlug(slug) === site ? slug : `${branch.slugPrefix}${slug}`.slice(0, max);
  }
  const owner = branchOfEquipmentSlug(slug);
  return owner ? slug.slice(owner.slugPrefix.length) : slug;
}

export function siteSlugProblem(slug: string, site: ContentSite, noun: string): string | null {
  if (site !== "main") {
    const branch = branchSiteConfig(site);
    if (siteOfSlug(slug) !== site) return `${noun} của ${branch.name} cần đường dẫn bắt đầu bằng ${branch.slugPrefix} (ví dụ ${branch.slugPrefix}san-pham-moi).`;
    return null;
  }
  const owner = listBranchSites().find((branch) => branch.hasProducts && slug.startsWith(branch.slugPrefix));
  if (owner) return `Đường dẫn bắt đầu bằng ${owner.slugPrefix} dành cho ${owner.name}. ${noun} của website chính dùng đường dẫn khác.`;
  return null;
}

/** Website nhánh có sản phẩm theo tham số URL (`?site=ev`); không có hoặc nhánh không có sản phẩm thì undefined (website chính). */
export function productSiteFromParam(raw: string | string[] | null | undefined): BranchSiteId | undefined {
  const value = Array.isArray(raw) ? raw[0] : raw;
  const branch = value ? findBranchSite(value) : undefined;
  return branch?.hasProducts ? branch.id : undefined;
}
