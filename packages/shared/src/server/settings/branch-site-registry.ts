import { logger } from "../shared/logger";
import { findBranchSite, setBranchSites } from "../shared/branch-site-paths";
import { readCustomBranchSites } from "./branch-sites.contract";
import { findBranchSitesSetting } from "./branch-sites.repository";

// Danh sách nhánh tạo ở CMS nằm trong DB; mỗi tiến trình Backend giữ một bản trong bộ nhớ (khuôn ở branch-site-paths.ts) để các hàm đổi slug ↔
// đường dẫn chạy đồng bộ. Đọc lại sau vài giây (nhiều tiến trình Backend vẫn thấy nhánh mới) và ngay sau mỗi lần ghi ở tiến trình này.
const registryTtlMs = 5_000;
let loadedAt = 0;
let loading: Promise<void> | null = null;

/** Nạp danh sách nhánh từ giá trị vừa đọc/ghi của site_settings.branch_sites. */
export function applyBranchSitesValue(value: unknown) {
  setBranchSites(readCustomBranchSites(value));
  loadedAt = Date.now();
}

/** Nạp danh sách nhánh từ DB nếu bản trong bộ nhớ đã cũ. Lỗi DB thì giữ bản cũ (nhánh có sẵn luôn còn). */
export async function ensureBranchSiteRegistry() {
  if (Date.now() - loadedAt < registryTtlMs) return;
  loading ??= findBranchSitesSetting()
    .then((row) => applyBranchSitesValue(row?.value))
    .catch((error: unknown) => { logger.warn("Không đọc được danh sách website nhánh; dùng danh sách đang có.", { error }); })
    .finally(() => { loading = null; });
  await loading;
}

/** Nhánh theo mã (sau khi nạp danh sách); không có thì undefined. */
export async function findBranchSiteById(id: string) {
  await ensureBranchSiteRegistry();
  return findBranchSite(id);
}
