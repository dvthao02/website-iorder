import { getBackupStatus } from "../backup/backup-status";
import { branchSiteConfig, customBranchSiteInputs, listBranchSites } from "../shared/branch-site-paths";
import { applyBranchSitesValue, ensureBranchSiteRegistry } from "./branch-site-registry";
import { branchSiteCreateRequestSchema, branchSiteDeleteRequestSchema, branchSiteStatusMap, branchSiteStatusRequestSchema, readBranchSiteStates, readStoredBranchSiteStates, type BranchSiteId, type BranchSiteRegistry, type BranchSitesResponse } from "./branch-sites.contract";
import { BranchSitePathError, BranchSiteStateError, countBranchSiteContent, createBranchSite, deleteBranchSite, findBranchSitesSetting, removeDeletedBranchSite, saveBranchSiteStatus } from "./branch-sites.repository";
import { getBranchSiteFrame } from "./branch-site-frame.service";

export { BranchSitePathError, BranchSiteStateError };
export { ensureBranchSiteRegistry, findBranchSiteById } from "./branch-site-registry";

/** Trạng thái từng nhánh (bật/tắt/đã xóa), cho website (gói nội dung dùng chung) và thanh bên CMS. */
export async function getBranchSiteStatuses() {
  const row = await findBranchSitesSetting();
  applyBranchSitesValue(row?.value);
  return branchSiteStatusMap(readBranchSiteStates(row?.value));
}

/** Danh sách nhánh tạo ở CMS và trạng thái mọi nhánh: website và CMS nạp lại khuôn từ đây. */
export async function getBranchSiteRegistry(): Promise<BranchSiteRegistry> {
  const statuses = await getBranchSiteStatuses();
  return { custom: customBranchSiteInputs(), statuses };
}

/** Danh sách nhánh kèm số liệu cho CMS › Website nhánh. */
export async function getBranchSitesOverview(): Promise<BranchSitesResponse> {
  const [row, backup] = await Promise.all([findBranchSitesSetting(), getBackupStatus().catch(() => null)]);
  applyBranchSitesValue(row?.value);
  const states = readBranchSiteStates(row?.value);
  // Nhánh đã xóa và đã gỡ khỏi danh sách không còn thẻ ở CMS (vẫn trong khuôn để URL cũ, thùng rác nhận ra).
  const sites = await Promise.all(listBranchSites().filter((site) => !states[site.id].removedAt).map(async (site) => {
    // Tên hiển thị: tên thương hiệu đặt trong khung của nhánh, lỗi đọc thì tên lúc tạo nhánh.
    const [name, stats] = await Promise.all([getBranchSiteFrame(site.id).then((frame) => frame.brandName, () => site.name), countBranchSiteContent(site)]);
    const state = states[site.id];
    return { id: site.id, name, path: site.path, hasProducts: site.hasProducts, builtIn: site.builtIn, status: state.status, changedAt: state.changedAt, ...stats, updatedAt: stats.updatedAt?.toISOString() ?? null };
  }));
  const removedIds = Object.entries(readStoredBranchSiteStates(row?.value)).filter(([, state]) => state.removedAt).map(([id]) => id);
  return { sites, version: row?.version ?? 0, lastBackupAt: backup?.lastSuccess?.finishedAt.toISOString() ?? null, removedIds };
}

/** Tạo website nhánh mới từ CMS; trả mã nhánh và phiên bản mới của danh sách. */
export async function createBranchSiteFromCms(input: unknown, userId: string) {
  const { id, name, shortName, hasProducts, expectedVersion } = branchSiteCreateRequestSchema.parse(input);
  const result = await createBranchSite({ id, name, shortName: shortName || name, hasProducts }, userId, expectedVersion);
  applyBranchSitesValue(result.value);
  return { id, version: result.version };
}

export async function updateBranchSiteStatus(id: BranchSiteId, input: unknown, userId: string) {
  await ensureBranchSiteRegistry();
  branchSiteConfig(id);
  const { status, expectedVersion } = branchSiteStatusRequestSchema.parse(input);
  return saveBranchSiteStatus(id, status, userId, expectedVersion);
}

export async function deleteBranchSiteContent(id: BranchSiteId, input: unknown, userId: string) {
  await ensureBranchSiteRegistry();
  const { confirm, expectedVersion, mode } = branchSiteDeleteRequestSchema.parse(input);
  if (confirm !== id) throw new BranchSiteStateError("Xác nhận xóa không khớp website nhánh.");
  // Nhánh đã xóa: gỡ khỏi danh sách ở CMS (chỉ đánh dấu, không đụng nội dung hay chuyển hướng).
  if (mode === "list") return { removed: true as const, ...await removeDeletedBranchSite(branchSiteConfig(id), userId, expectedVersion) };
  return { removed: false as const, result: await deleteBranchSite(branchSiteConfig(id), userId, expectedVersion) };
}
