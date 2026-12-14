import { eq } from "drizzle-orm";

import { getDb } from "@iorder/shared/db/client";
import { auditLogs, siteSettings } from "@iorder/shared/db/schema";
import type { BranchSiteConfig } from "../shared/branch-site-paths";
import { assertContentVersion, ContentVersionConflictError } from "../shared/content-version";
import type { BranchSiteFrame } from "./branch-site-frame.contract";

export async function findBranchSiteFrame(site: BranchSiteConfig) {
  const [row] = await getDb().select().from(siteSettings).where(eq(siteSettings.key, site.settingKey)).limit(1);
  return row;
}

export function saveBranchSiteFrame(site: BranchSiteConfig, values: BranchSiteFrame, userId: string, expectedVersion?: number) {
  const description = `Khung website ${site.name} (${site.path})`;
  return getDb().transaction(async (tx) => {
    const [before] = await tx.select().from(siteSettings).where(eq(siteSettings.key, site.settingKey)).for("update");
    if (expectedVersion !== undefined) assertContentVersion(before?.version ?? 0, expectedVersion);
    const version = (before?.version ?? 0) + 1;
    const [after] = await tx.insert(siteSettings).values({ key: site.settingKey, value: values, description, updatedBy: userId, version })
      .onConflictDoUpdate({ target: siteSettings.key, set: { value: values, description, updatedBy: userId, version, updatedAt: new Date() }, setWhere: eq(siteSettings.version, version - 1) }).returning();
    if (!after) throw new ContentVersionConflictError();
    // Giữ tên hành động cũ của nhánh EV để nhật ký hoạt động đọc liền mạch; nhánh khác ghi theo mã nhánh.
    await tx.insert(auditLogs).values({ userId, action: site.id === "ev" ? "ev_site.update" : "branch_site.frame_update", entityType: "site_setting", entityId: after.id, beforeData: before?.value ?? null, afterData: { site: site.id, ...values } });
    return after;
  });
}
