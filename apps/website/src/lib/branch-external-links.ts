import type { ExternalLinks } from "@iorder/shared/server/settings/external-links.contract";
import type { BranchSiteFrame } from "@iorder/shared/server/settings/branch-site-frame.contract";

/** Liên kết ngoài của website nhánh: mạng xã hội riêng của nhánh (CMS › Website nhánh › Giao diện & điều hướng) thay cho của website chính; để trống thì dùng của website chính. */
export function branchExternalLinks(links: ExternalLinks | null, frame: Pick<BranchSiteFrame, "facebookUrl" | "zaloUrl" | "youtubeUrl">): ExternalLinks | null {
  const own = { facebook: frame.facebookUrl ?? null, zalo: frame.zaloUrl ?? null, youtube: frame.youtubeUrl ?? null };
  if (!own.facebook && !own.zalo && !own.youtube) return links;
  const base = links ?? { appLogin: null, trial: null, facebook: null, zalo: null, youtube: null, appStore: null, googlePlay: null, others: [] };
  return { ...base, facebook: own.facebook ?? base.facebook, zalo: own.zalo ?? base.zalo, youtube: own.youtube ?? base.youtube };
}
