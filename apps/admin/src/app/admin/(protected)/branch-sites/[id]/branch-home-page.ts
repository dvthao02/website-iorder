import { getAdminPageById, getAdminPagesPage } from "@/lib/backend";
import type { BranchSite } from "@iorder/shared/server/shared/branch-site-paths";

/** Trang chủ của một website nhánh (Trang CMS có slug bằng mã nhánh, vd. `ev`), dùng cho SEO của nhánh; chưa có thì null. */
export async function getBranchHomePage(site: BranchSite) {
  const { items } = await getAdminPagesPage({ kind: site.id, query: site.homeSlug, pageSize: 100 });
  const home = items.find((page) => page.slug === site.homeSlug);
  return home ? getAdminPageById(home.id) : null;
}
