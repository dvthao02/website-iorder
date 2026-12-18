import { eq } from "drizzle-orm";

import { getDb } from "@iorder/shared/db/client";
import { auditLogs, siteSettings } from "@iorder/shared/db/schema";

import { assertContentVersion, ContentVersionConflictError } from "../shared/content-version";
import { targetKeywordGroups, tidyKeyword, type TargetKeywordGroup } from "./seo-keywords";
import { targetKeywordGroupsSchema, withoutTargetKeyword, withTargetKeyword, type AddTargetKeywordRequest } from "./seo-target-keywords.contract";

// Cụm từ khóa mục tiêu người vận hành thêm/xóa ở CMS › Từ khóa SEO. Lưu một dòng site_settings (JSONB có schema);
// chưa có dòng hoặc giá trị hỏng (sửa tay trong DB) thì dùng bộ mặc định trong mã, không chặn màn.
export const targetKeywordsKey = "seo.target_keywords";
const description = "Cụm từ khóa mục tiêu theo nhóm (CMS › Từ khóa SEO)";

export async function getTargetKeywordGroups(): Promise<{ groups: TargetKeywordGroup[]; version: number }> {
  const [row] = await getDb().select({ value: siteSettings.value, version: siteSettings.version }).from(siteSettings).where(eq(siteSettings.key, targetKeywordsKey)).limit(1);
  const parsed = targetKeywordGroupsSchema.safeParse(row?.value);
  return { groups: parsed.success ? parsed.data : targetKeywordGroups.map(group => ({ ...group, keywords: [...group.keywords] })), version: row?.version ?? 0 };
}

async function writeTargetKeywords(userId: string, expectedVersion: number, action: string, change: (groups: TargetKeywordGroup[]) => TargetKeywordGroup[], detail: Record<string, unknown>) {
  return getDb().transaction(async (tx) => {
    const [before] = await tx.select().from(siteSettings).where(eq(siteSettings.key, targetKeywordsKey)).for("update");
    assertContentVersion(before?.version ?? 0, expectedVersion);
    const parsedBefore = targetKeywordGroupsSchema.safeParse(before?.value);
    const current = parsedBefore.success ? parsedBefore.data : targetKeywordGroups.map(group => ({ ...group, keywords: [...group.keywords] }));
    const value = targetKeywordGroupsSchema.parse(change(current));
    const next = (before?.version ?? 0) + 1;
    // Lần lưu đầu chưa có dòng để khóa: điều kiện version ở nhánh ON CONFLICT chặn ghi đè đồng thời.
    const [after] = await tx.insert(siteSettings).values({ key: targetKeywordsKey, value, description, updatedBy: userId, version: next })
      .onConflictDoUpdate({ target: siteSettings.key, set: { value, description, updatedBy: userId, version: next, updatedAt: new Date() }, setWhere: eq(siteSettings.version, next - 1) }).returning();
    if (!after) throw new ContentVersionConflictError();
    await tx.insert(auditLogs).values({ userId, action, entityType: "seo_target_keyword", entityId: null, beforeData: null, afterData: detail });
    return { groups: value, version: after.version };
  });
}

/** Thêm một cụm (vào nhóm có sẵn hoặc nhóm mới). Ném TargetKeywordError khi trùng/hết chỗ, ContentVersionConflictError khi người khác vừa sửa. */
export function addTargetKeyword(request: AddTargetKeywordRequest, userId: string) {
  const keyword = tidyKeyword(request.keyword);
  return writeTargetKeywords(userId, request.expectedVersion, "seo_target_keyword.create", groups => withTargetKeyword(groups, request), { keyword, group: request.group ?? request.newGroupLabel ?? null });
}

/** Xóa một cụm khỏi danh sách. Không đụng từ khóa chính đã đặt ở các trang. */
export function removeTargetKeyword(keyword: string, userId: string, expectedVersion: number) {
  return writeTargetKeywords(userId, expectedVersion, "seo_target_keyword.delete", groups => withoutTargetKeyword(groups, keyword), { keyword: tidyKeyword(keyword) });
}
