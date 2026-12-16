import { logger } from "@iorder/shared/server/shared/logger";
import { getBranchSiteFrame, getBranchSiteList, getPublishedPageSummaries } from "@/lib/backend";
import { getT } from "@/lib/messages";
import { SiteLink as Link } from "./site-link";

export type LiveBranch = { id: string; name: string; path: string };

/**
 * Các website nhánh (iOrder EV…) khách có thể vào được. Chỉ nhánh đang bật VÀ đã xuất bản trang chủ: Backend bỏ trang của nhánh đang tắt hoặc đã xóa khỏi
 * danh sách trang công khai, nên nhánh mới tạo (trang chủ còn nháp), đang tắt hay đã xóa không bao giờ có liên kết dẫn tới 404 hay bị đưa về trang chủ.
 * Lỗi đọc dữ liệu thì không hiện gì (chân trang không được làm hỏng cả website).
 */
export async function getLiveBranches(): Promise<LiveBranch[]> {
  try {
    const [sites, pages] = await Promise.all([getBranchSiteList(), getPublishedPageSummaries()]);
    const live = sites.filter((site) => pages.some((page) => page.slug === site.homeSlug));
    return await Promise.all(live.map(async (site) => ({ id: site.id, name: (await getBranchSiteFrame(site.id)).brandName, path: site.path })));
  } catch (error) {
    logger.warn("Không đọc được danh sách website nhánh cho chân trang; bỏ qua dòng liên kết nhánh.", { error });
    return [];
  }
}

/** Dòng liên kết tới các website nhánh ở chân trang website chính, để khách và Google từ iorder.vn đi sang nhánh mà không phải thêm tay vào menu. */
export async function SiteBranchLinks({ branches }: { branches: readonly LiveBranch[] }) {
  const t = await getT();
  return <nav aria-label={t("footer.branches")} className="site-footer__branches">
    <span>{t("footer.branches")}:</span>
    <ul>{branches.map((branch) => <li key={branch.id}><Link className="site-footer__back" href={branch.path}>{branch.name}</Link></li>)}</ul>
  </nav>;
}
