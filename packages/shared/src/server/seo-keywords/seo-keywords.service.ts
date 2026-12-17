import { eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@iorder/shared/db/client";
import { equipmentGroups, offerings, pages, posts, salesEquipment } from "@iorder/shared/db/schema";
import { equipmentInputSchema } from "../equipment/equipment.contract";
import { getEquipmentById, writeEquipment } from "../equipment/equipment.service";
import { adminOfferingInputSchema } from "../offerings/offering-content.contract";
import { getAdminOfferingById, updateAdminOffering } from "../offerings/offerings.service";
import { contentSeoSchema } from "../shared/content-seo";
import { ContentVersionConflictError } from "../shared/content-version";
import { equipmentPublicPath, offeringPublicPath } from "../shared/content-paths";
import { keywordKey, suggestFocusKeyword, targetKeywordGroups, type KeywordSuggestionBasis, type TargetKeywordGroup } from "./seo-keywords";

export type KeywordSuggestionKind = "equipment" | "software" | "solution";
export type KeywordSuggestionRow = {
  kind: KeywordSuggestionKind; id: string; name: string; status: string; path: string | null; groupName: string | null;
  suggestion: string; reason: string; basis: KeywordSuggestionBasis; cluster: string | null;
  /** Mục khác đã nhắm đúng cụm này (CMS báo trùng, không chặn). */ conflictWith: string | null;
};

/** Loại nội dung đang nhắm một từ khóa (CMS dựng đường dẫn màn sửa từ loại + id). */
export type KeywordTargetKind = "news" | "guide" | "page" | "software" | "solution" | "equipment";
export type KeywordUsage = { kind: KeywordTargetKind; id: string; name: string; status: string };
/** Một cụm mục tiêu và các trang đang nhắm nó làm từ khóa chính: 0 = chưa có trang đích, >1 = các trang tự tranh nhau. */
export type TargetKeywordCoverage = { group: TargetKeywordGroup["id"]; label: string; keywords: { keyword: string; pages: KeywordUsage[] }[] };

export const applyKeywordsRequestSchema = z.object({
  items: z.array(z.object({ kind: z.enum(["equipment", "software", "solution"]), id: z.string().uuid(), keyword: z.string().trim().min(2).max(80) }).strict()).min(1).max(200),
}).strict();
export type ApplyKeywordsRequest = z.infer<typeof applyKeywordsRequestSchema>;

const focusOf = (seo: unknown) => contentSeoSchema.pick({ focusKeyword: true }).strip().safeParse(seo ?? {}).data?.focusKeyword?.trim() || null;

/** Từ khóa chính đang dùng ở mọi nội dung (chưa xóa): khóa so khớp → các mục đang nhắm. */
async function keywordUsages() {
  const db = getDb();
  const [postRows, pageRows, offeringRows, equipmentRows] = await Promise.all([
    db.select({ id: posts.id, name: posts.title, type: posts.type, status: posts.status, seo: posts.seo }).from(posts).where(isNull(posts.deletedAt)),
    db.select({ id: pages.id, name: pages.title, status: pages.status, seo: pages.seo }).from(pages).where(isNull(pages.deletedAt)),
    db.select({ id: offerings.id, name: offerings.title, type: offerings.type, status: offerings.status, seo: offerings.seo }).from(offerings).where(isNull(offerings.deletedAt)),
    db.select({ id: salesEquipment.id, name: salesEquipment.name, status: salesEquipment.status, seo: salesEquipment.seo }).from(salesEquipment).where(isNull(salesEquipment.deletedAt)),
  ]);
  const used = new Map<string, KeywordUsage[]>();
  const add = (kind: KeywordTargetKind, row: { id: string; name: string; status: string; seo: unknown }) => {
    const keyword = focusOf(row.seo);
    if (!keyword) return;
    const key = keywordKey(keyword);
    used.set(key, [...used.get(key) ?? [], { kind, id: row.id, name: row.name, status: row.status }]);
  };
  for (const row of postRows) add(row.type === "guide" ? "guide" : "news", row);
  for (const row of pageRows) add("page", row);
  for (const row of offeringRows) if (row.type === "software" || row.type === "solution") add(row.type, row);
  for (const row of equipmentRows) add("equipment", row);
  return used;
}

/** Mỗi cụm mục tiêu đang có trang nào nhắm làm từ khóa chính (đang hiện trước). */
function targetCoverage(used: Map<string, KeywordUsage[]>): TargetKeywordCoverage[] {
  const published = (usage: KeywordUsage) => usage.status === "published" ? 0 : 1;
  return targetKeywordGroups.map(group => ({
    group: group.id, label: group.label,
    keywords: group.keywords.map(keyword => ({ keyword, pages: [...used.get(keywordKey(keyword)) ?? []].sort((a, b) => published(a) - published(b) || a.name.localeCompare(b.name, "vi")) })),
  }));
}

/** Phần mềm, giải pháp và thiết bị (chưa xóa) chưa đặt từ khóa chính, kèm đề xuất. Không ghi gì. */
export async function listKeywordSuggestions(scope: { equipment: boolean; offerings: boolean }, usages?: Promise<Map<string, KeywordUsage[]>>): Promise<KeywordSuggestionRow[]> {
  const db = getDb();
  const [used, equipmentRows, offeringRows] = await Promise.all([
    usages ?? keywordUsages(),
    scope.equipment ? db.select({ id: salesEquipment.id, name: salesEquipment.name, slug: salesEquipment.slug, status: salesEquipment.status, seo: salesEquipment.seo, groupName: equipmentGroups.name })
      .from(salesEquipment).innerJoin(equipmentGroups, eq(equipmentGroups.id, salesEquipment.groupId)).where(isNull(salesEquipment.deletedAt)) : Promise.resolve([]),
    scope.offerings ? db.select({ id: offerings.id, name: offerings.title, slug: offerings.slug, type: offerings.type, status: offerings.status, seo: offerings.seo, summary: offerings.summary })
      .from(offerings).where(isNull(offerings.deletedAt)) : Promise.resolve([]),
  ]);
  const rows: KeywordSuggestionRow[] = [];
  const add = (row: Omit<KeywordSuggestionRow, "conflictWith">) => rows.push({ ...row, conflictWith: used.get(keywordKey(row.suggestion))?.[0]?.name ?? null });
  for (const item of equipmentRows) {
    if (focusOf(item.seo)) continue;
    const { keyword, ...basis } = suggestFocusKeyword({ kind: "equipment", name: item.name, groupName: item.groupName });
    add({ kind: "equipment", id: item.id, name: item.name, status: item.status, path: equipmentPublicPath(item.slug), groupName: item.groupName, suggestion: keyword, ...basis });
  }
  for (const item of offeringRows) {
    if (focusOf(item.seo) || (item.type !== "software" && item.type !== "solution")) continue;
    const kind = item.type;
    const { keyword, ...basis } = suggestFocusKeyword({ kind, name: item.name, summary: item.summary });
    add({ kind, id: item.id, name: item.name, status: item.status, path: offeringPublicPath(item.slug, kind), groupName: kind === "software" ? "Phần mềm" : "Giải pháp", suggestion: keyword, ...basis });
  }
  // Mục đang hiện trên website trước, rồi theo tên.
  return rows.sort((a, b) => Number(b.status === "published") - Number(a.status === "published") || a.name.localeCompare(b.name, "vi"));
}

/** Màn CMS › Từ khóa SEO: mục chưa có từ khóa chính kèm đề xuất, và độ phủ của từng cụm mục tiêu. Đọc từ khóa đang dùng một lần cho cả hai. */
export async function getKeywordOverview(scope: { equipment: boolean; offerings: boolean }) {
  const usages = keywordUsages();
  const [items, used] = await Promise.all([listKeywordSuggestions(scope, usages), usages]);
  return { items, coverage: targetCoverage(used) };
}

export type ApplyKeywordResult = { id: string; ok: true } | { id: string; ok: false; message: string };

/**
 * Ghi từ khóa chính người vận hành đã duyệt. Đi qua service sửa của từng mô-đun (có phiên bản, lịch sử, nhật ký), chỉ đổi seo.focusKeyword;
 * trạng thái xuất bản giữ nguyên (từ khóa chính không hiện trên website). Mục nào đã có từ khóa (người khác vừa đặt) thì bỏ qua, không ghi đè.
 */
export async function applyKeywordSuggestions(request: ApplyKeywordsRequest, userId: string, can: (kind: KeywordSuggestionKind) => boolean, onUnexpected: (error: unknown, id: string) => void): Promise<ApplyKeywordResult[]> {
  const results: ApplyKeywordResult[] = [];
  for (const item of request.items) {
    if (!can(item.kind)) { results.push({ id: item.id, ok: false, message: "Bạn không có quyền sửa mục này." }); continue; }
    try {
      if (item.kind === "equipment") {
        const current = await getEquipmentById(item.id);
        if (!current) { results.push({ id: item.id, ok: false, message: "Không tìm thấy thiết bị." }); continue; }
        if (focusOf(current.seo)) { results.push({ id: item.id, ok: false, message: "Mục đã có từ khóa chính, không ghi đè." }); continue; }
        const input = Object.fromEntries(Object.keys(equipmentInputSchema.shape).map(key => [key, (current as Record<string, unknown>)[key]]));
        await writeEquipment("items", item.id, { ...input, seo: { ...(current.seo ?? {}), focusKeyword: item.keyword } }, userId, "Đặt từ khóa chính (duyệt từ đề xuất SEO)", current.version);
      } else {
        const current = await getAdminOfferingById(item.id);
        if (!current || current.type !== item.kind) { results.push({ id: item.id, ok: false, message: "Không tìm thấy sản phẩm." }); continue; }
        if (focusOf(current.seo)) { results.push({ id: item.id, ok: false, message: "Mục đã có từ khóa chính, không ghi đè." }); continue; }
        const input = Object.fromEntries(Object.keys(adminOfferingInputSchema.shape).map(key => [key, (current as Record<string, unknown>)[key]]));
        await updateAdminOffering(item.id, adminOfferingInputSchema.parse({ ...input, seo: { ...(current.seo ?? {}), focusKeyword: item.keyword } }), userId, "Đặt từ khóa chính (duyệt từ đề xuất SEO)", current.draftVersion);
      }
      results.push({ id: item.id, ok: true });
    } catch (error) {
      if (error instanceof z.ZodError) results.push({ id: item.id, ok: false, message: "Dữ liệu của mục chưa hợp lệ; mở màn sửa để kiểm tra." });
      else if (error instanceof ContentVersionConflictError) results.push({ id: item.id, ok: false, message: "Mục vừa được người khác sửa; tải lại rồi duyệt lại." });
      else { onUnexpected(error, item.id); results.push({ id: item.id, ok: false, message: "Không lưu được mục này (lỗi máy chủ, đã ghi Nhật ký lỗi)." }); }
    }
  }
  return results;
}
