import { eq } from "drizzle-orm";

import { getDb } from "@iorder/shared/db/client";
import { auditLogs, siteSettings } from "@iorder/shared/db/schema";
import { assertContentVersion, ContentVersionConflictError } from "../shared/content-version";
import type { FooterConfig } from "./footer-config.contract";

const settingKey = "footer_config";

export async function findFooterConfig() {
  const [row] = await getDb().select().from(siteSettings).where(eq(siteSettings.key, settingKey)).limit(1);
  return row;
}

export function saveFooterConfig(values: FooterConfig, userId: string, expectedVersion?: number) {
  return getDb().transaction(async (tx) => {
    const [before] = await tx.select().from(siteSettings).where(eq(siteSettings.key, settingKey)).for("update");
    if (expectedVersion !== undefined) assertContentVersion(before?.version ?? 0, expectedVersion);
    const version = (before?.version ?? 0) + 1;
    const [after] = await tx.insert(siteSettings).values({ key: settingKey, value: values, description: "Cấu hình chân trang website", updatedBy: userId, version })
      .onConflictDoUpdate({ target: siteSettings.key, set: { value: values, description: "Cấu hình chân trang website", updatedBy: userId, version, updatedAt: new Date() }, setWhere: eq(siteSettings.version, version - 1) }).returning();
    if (!after) throw new ContentVersionConflictError();
    await tx.insert(auditLogs).values({ userId, action: "footer_config.update", entityType: "site_setting", entityId: after.id, beforeData: before?.value ?? null, afterData: values });
    return after;
  });
}
