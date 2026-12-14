import { branchSiteConfig, listBranchSites, type BranchSiteId } from "../shared/branch-site-paths";
import { ensureBranchSiteRegistry } from "./branch-site-registry";
import { branchSiteFrameSchema, defaultBranchSiteFrame, type BranchSiteFrame } from "./branch-site-frame.contract";
import { findBranchSiteFrame, saveBranchSiteFrame } from "./branch-site-frame.repository";
import { parseStoredSetting } from "./stored-setting";

function parseFrame(id: BranchSiteId, value: unknown) {
  const site = branchSiteConfig(id);
  const fallback = defaultBranchSiteFrame(site);
  return parseStoredSetting(branchSiteFrameSchema, value ?? fallback, site.settingKey, fallback) ?? fallback;
}

export async function getBranchSiteFrame(id: BranchSiteId): Promise<BranchSiteFrame> {
  return parseFrame(id, (await findBranchSiteFrame(branchSiteConfig(id)))?.value);
}

/** Khung của mọi nhánh, cho gói nội dung dùng chung của website. */
export async function getBranchSiteFrames(): Promise<Record<BranchSiteId, BranchSiteFrame>> {
  await ensureBranchSiteRegistry();
  const frames = await Promise.all(listBranchSites().map(async (site) => [site.id, await getBranchSiteFrame(site.id)] as const));
  return Object.fromEntries(frames) as Record<BranchSiteId, BranchSiteFrame>;
}

export async function getBranchSiteFrameWithVersion(id: BranchSiteId) {
  const row = await findBranchSiteFrame(branchSiteConfig(id));
  return { frame: parseFrame(id, row?.value), version: row?.version ?? 0 };
}

export async function updateBranchSiteFrame(id: BranchSiteId, input: unknown, userId: string, expectedVersion?: number) {
  const values = branchSiteFrameSchema.parse(input);
  const saved = await saveBranchSiteFrame(branchSiteConfig(id), values, userId, expectedVersion);
  return { frame: values, version: saved.version };
}
