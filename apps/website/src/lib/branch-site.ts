import { notFound } from "next/navigation";

import { getBranchSite } from "./backend";

/** Header trong yêu cầu đã qua proxy, mang mã website nhánh đang xem (để trang 404 của nhánh biết nhánh nào; proxy xóa giá trị khách tự gửi). */
export const branchSiteHeader = "x-iorder-branch-site";
/** Thư mục route chung của mọi website nhánh (app/(branches)/branch-site/[site]); khách không mở thẳng địa chỉ này. */
export const branchSiteRoutePrefix = "/branch-site";

/** Website nhánh theo mã trong đường dẫn route; không có thì trang 404. */
export async function requireBranchSite(id: string) {
  const site = await getBranchSite(id);
  if (!site) notFound();
  return site;
}
