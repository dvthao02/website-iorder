import { eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@iorder/shared/db/client";
import { equipmentGroups, offerings, pages, posts, salesEquipment } from "@iorder/shared/db/schema";
import { equipmentInputSchema } from "../equipment/equipment.contract";
import { getEquipmentById, writeEquipment } from "../equipment/equipment.service";
import { adminOfferingInputSchema } from "../offerings/offering-content.contract";
import { getAdminOfferingById, updateAdminOffering } from "../offerings/offerings.service";
import { getAdminPageById, saveAdminPage } from "../pages/pages.service";
import { adminPostInputSchema } from "../posts/posts.contract";
import { findAdminPostById } from "../posts/posts.repository";
import { updateAdminPost } from "../posts/posts.service";
import { contentSeoSchema } from "../shared/content-seo";
import { ContentLockedError, ContentVersionConflictError } from "../shared/content-version";
import { equipmentPublicPath, offeringPublicPath, pagePublicPath, postPublicPath } from "../shared/content-paths";
import { keywordKey, suggestFocusKeyword, type KeywordSuggestionBasis, type TargetKeywordGroup } from "./seo-keywords";
import { getTargetKeywordGroups } from "./seo-target-keywords";

export type KeywordSuggestionKind = "equipment" | "software" | "solution";
export type KeywordSuggestionRow = {
  kind: KeywordSuggestionKind; id: string; name: string; status: string; path: string | null; groupName: string | null;
  suggestion: string; reason: string; basis: KeywordSuggestionBasis; cluster: string | null;
  /** Mục khác đã nhắm đúng cụm này (CMS báo trùng, không chặn). */ conflictWith: string | null;
};

/** Loại nội dung đang nhắm một từ khóa (CMS dựng đường dẫn màn sửa từ loại + id). */
export type KeywordTargetKind = "news" | "guide" | "page" | "software" | "solution" | "equipment";
export type KeywordUsage = { kind: KeywordTargetKind; id: string; name: string; status: string };
/** Nội dung đang hiện trên website, chọn được làm trang đích cho một cụm (kèm từ khóa chính hiện tại nếu có). */
export type KeywordCandidate = KeywordUsage & { path: string; focusKeyword: string | null };
/** Một cụm mục tiêu và các trang đang nhắm nó làm từ khóa chính: 0 = chưa có trang đích, >1 = các trang tự tranh nhau. */
export type TargetKeywordCoverage = { group: string; label: string; keywords: { keyword: string; pages: KeywordUsage[] }[] };

// keyword null = bỏ từ khóa chính (gỡ trang khỏi cụm). replace = cho ghi đè từ khóa đang có (người vận hành đã xác nhận ở CMS); không gửi thì mục đã có từ khóa được bỏ qua.
export const applyKeywordsRequestSchema = z.object({
  items: z.array(z.object({
    kind: z.enum(["equipment", "software", "solution", "news", "guide", "page"]), id: z.string().uuid(),
    keyword: z.string().trim().min(2).max(80).nullable(), replace: z.boolean().optional(),
  }).strict().refine(item => item.keyword !== null || item.replace === true, { message: "Bỏ từ khóa cần replace." })).min(1).max(200),
}).strict();
export type ApplyKeywordsRequest = z.infer<typeof applyKeywordsRequestSchema>;

const focusOf = (seo: unknown) => contentSeoSchema.pick({ focusKeyword: true }).strip().safeParse(seo ?? {}).data?.focusKeyword?.trim() || null;

/** Từ khóa chính đang dùng ở mọi nội dung (chưa xóa): khóa so khớp → các mục đang nhắm; kèm danh sách nội dung đang hiện chọn được làm trang đích. */
async function keywordUsages() {
  const db = getDb();
  const [postRows, pageRows, offeringRows, equipmentRows] = await Promise.all([
    db.select({ id: posts.id, name: posts.title, slug: posts.slug, type: posts.type, status: posts.status, seo: posts.seo }).from(posts).where(isNull(posts.deletedAt)),
    db.select({ id: pages.id, name: pages.title, slug: pages.slug, status: pages.status, seo: pages.seo }).from(pages).where(isNull(pages.deletedAt)),
    db.select({ id: offerings.id, name: offerings.title, slug: offerings.slug, type: offerings.type, status: offerings.status, seo: offerings.seo }).from(offerings).where(isNull(offerings.deletedAt)),
    db.select({ id: salesEquipment.id, name: salesEquipment.name, slug: salesEquipment.slug, status: salesEquipment.status, seo: salesEquipment.seo }).from(salesEquipment).where(isNull(salesEquipment.deletedAt)),
  ]);
  const used = new Map<string, KeywordUsage[]>();
  const candidates: KeywordCandidate[] = [];
  const add = (kind: KeywordTargetKind, row: { id: string; name: string; status: string; seo: unknown }, path: string | null) => {
    const keyword = focusOf(row.seo);
    // Trang neo trong trang khác (#) không có URL riêng nên không làm trang đích được.
    if (row.status === "published" && path && !path.includes("#")) candidates.push({ kind, id: row.id, name: row.name, status: row.status, path, focusKeyword: keyword });
    if (!keyword) return;
    const key = keywordKey(keyword);
    used.set(key, [...used.get(key) ?? [], { kind, id: row.id, name: row.name, status: row.status }]);
  };
  for (const row of postRows) add(row.type === "guide" ? "guide" : "news", row, postPublicPath(row.slug, row.type));
  for (const row of pageRows) add("page", row, pagePublicPath(row.slug));
  for (const row of offeringRows) if (row.type === "software" || row.type === "solution") add(row.type, row, offeringPublicPath(row.slug, row.type));
  for (const row of equipmentRows) add("equipment", row, equipmentPublicPath(row.slug));
  return { used, candidates };
}

/** Mỗi cụm mục tiêu đang có trang nào nhắm làm từ khóa chính (đang hiện trước). */
function targetCoverage(used: Map<string, KeywordUsage[]>, groups: readonly TargetKeywordGroup[]): TargetKeywordCoverage[] {
  const published = (usage: KeywordUsage) => usage.status === "published" ? 0 : 1;
  return groups.map(group => ({
    group: group.id, label: group.label,
    keywords: group.keywords.map(keyword => ({ keyword, pages: [...used.get(keywordKey(keyword)) ?? []].sort((a, b) => published(a) - published(b) || a.name.localeCompare(b.name, "vi")) })),
  }));
}

/** Phần mềm, giải pháp và thiết bị (chưa xóa) chưa đặt từ khóa chính, kèm đề xuất. Không ghi gì. */
export async function listKeywordSuggestions(scope: { equipment: boolean; offerings: boolean }, usages?: ReturnType<typeof keywordUsages>, targets?: Promise<{ groups: TargetKeywordGroup[] }>): Promise<KeywordSuggestionRow[]> {
  const db = getDb();
  const [{ used }, { groups }, equipmentRows, offeringRows] = await Promise.all([
    usages ?? keywordUsages(),
    targets ?? getTargetKeywordGroups(),
    scope.equipment ? db.select({ id: salesEquipment.id, name: salesEquipment.name, slug: salesEquipment.slug, status: salesEquipment.status, seo: salesEquipment.seo, groupName: equipmentGroups.name })
      .from(salesEquipment).innerJoin(equipmentGroups, eq(equipmentGroups.id, salesEquipment.groupId)).where(isNull(salesEquipment.deletedAt)) : Promise.resolve([]),
    scope.offerings ? db.select({ id: offerings.id, name: offerings.title, slug: offerings.slug, type: offerings.type, status: offerings.status, seo: offerings.seo, summary: offerings.summary })
      .from(offerings).where(isNull(offerings.deletedAt)) : Promise.resolve([]),
  ]);
  const rows: KeywordSuggestionRow[] = [];
  const add = (row: Omit<KeywordSuggestionRow, "conflictWith">) => rows.push({ ...row, conflictWith: used.get(keywordKey(row.suggestion))?.[0]?.name ?? null });
  for (const item of equipmentRows) {
    if (focusOf(item.seo)) continue;
    const { keyword, ...basis } = suggestFocusKeyword({ kind: "equipment", name: item.name, groupName: item.groupName }, groups);
    add({ kind: "equipment", id: item.id, name: item.name, status: item.status, path: equipmentPublicPath(item.slug), groupName: item.groupName, suggestion: keyword, ...basis });
  }
  for (const item of offeringRows) {
    if (focusOf(item.seo) || (item.type !== "software" && item.type !== "solution")) continue;
    const kind = item.type;
    const { keyword, ...basis } = suggestFocusKeyword({ kind, name: item.name, summary: item.summary }, groups);
    add({ kind, id: item.id, name: item.name, status: item.status, path: offeringPublicPath(item.slug, kind), groupName: kind === "software" ? "Phần mềm" : "Giải pháp", suggestion: keyword, ...basis });
  }
  // Mục đang hiện trên website trước, rồi theo tên.
  return rows.sort((a, b) => Number(b.status === "published") - Number(a.status === "published") || a.name.localeCompare(b.name, "vi"));
}

const viewable = (kind: KeywordTargetKind, scope: KeywordScope) => kind === "equipment" ? scope.equipment : kind === "software" || kind === "solution" ? scope.offerings : kind === "page" ? scope.pages : scope.posts;
export type KeywordScope = { equipment: boolean; offerings: boolean; pages: boolean; posts: boolean };

/**
 * Màn CMS › Từ khóa SEO: mục chưa có từ khóa chính kèm đề xuất, độ phủ của từng cụm mục tiêu, và nội dung đang hiện chọn được làm trang đích
 * (chỉ loại người dùng được xem). Đọc từ khóa đang dùng một lần cho cả ba.
 */
export async function getKeywordOverview(scope: KeywordScope) {
  const usages = keywordUsages();
  const targets = getTargetKeywordGroups();
  const [items, { used, candidates }, { groups, version }] = await Promise.all([listKeywordSuggestions(scope, usages, targets), usages, targets]);
  return { items, targets: groups, targetsVersion: version, coverage: targetCoverage(used, groups), candidates: candidates.filter(item => viewable(item.kind, scope)).sort((a, b) => a.name.localeCompare(b.name, "vi")) };
}

/** Độ phủ của danh sách cụm vừa đổi (sau khi thêm/xóa cụm): các trang đang nhắm từng cụm. */
export async function getTargetCoverage(groups: readonly TargetKeywordGroup[]) {
  const { used } = await keywordUsages();
  return targetCoverage(used, groups);
}

export type ApplyKeywordResult = { id: string; ok: true } | { id: string; ok: false; message: string };
type ApplyItem = ApplyKeywordsRequest["items"][number];
const changeNote = (item: ApplyItem) => item.keyword === null ? "Bỏ từ khóa chính (màn Từ khóa SEO)" : item.replace ? "Đổi từ khóa chính (màn Từ khóa SEO)" : "Đặt từ khóa chính (duyệt từ đề xuất SEO)";
const withFocus = (seo: unknown, keyword: string | null) => ({ ...(seo as Record<string, unknown> ?? {}), focusKeyword: keyword });
const pick = (shape: Record<string, unknown>, current: object) => Object.fromEntries(Object.keys(shape).map(key => [key, Reflect.get(current, key)]));

/** Ghi từ khóa chính cho một mục qua service sửa của mô-đun đó. Trả thông báo khi không ghi (không tìm thấy, đã có từ khóa mà không cho ghi đè). */
async function writeFocusKeyword(item: ApplyItem, userId: string): Promise<string | null> {
  const blocked = (seo: unknown) => Boolean(focusOf(seo)) && !item.replace;
  if (item.kind === "equipment") {
    const current = await getEquipmentById(item.id);
    if (!current) return "Không tìm thấy thiết bị.";
    if (blocked(current.seo)) return "Mục đã có từ khóa chính, không ghi đè.";
    await writeEquipment("items", item.id, { ...pick(equipmentInputSchema.shape, current), seo: withFocus(current.seo, item.keyword) }, userId, changeNote(item), current.version);
  } else if (item.kind === "software" || item.kind === "solution") {
    const current = await getAdminOfferingById(item.id);
    if (!current || current.type !== item.kind) return "Không tìm thấy sản phẩm.";
    if (blocked(current.seo)) return "Mục đã có từ khóa chính, không ghi đè.";
    await updateAdminOffering(item.id, adminOfferingInputSchema.parse({ ...pick(adminOfferingInputSchema.shape, current), seo: withFocus(current.seo, item.keyword) }), userId, changeNote(item), current.draftVersion);
  } else if (item.kind === "page") {
    const current = await getAdminPageById(item.id);
    if (!current) return "Không tìm thấy trang.";
    if (blocked(current.seo)) return "Mục đã có từ khóa chính, không ghi đè.";
    const { title, slug, template, status, seoTitle, seoDescription, canonicalUrl, seo, scheduledAt, blocks } = current;
    await saveAdminPage(item.id, { title, slug, template, status, seoTitle, seoDescription, canonicalUrl, seo: withFocus(seo, item.keyword), scheduledAt, blocks }, userId, { expectedVersion: current.draftVersion, changeNote: changeNote(item) });
  } else {
    const current = await findAdminPostById(item.id);
    if (!current || (current.type === "guide") !== (item.kind === "guide")) return "Không tìm thấy bài viết.";
    if (blocked(current.seo)) return "Mục đã có từ khóa chính, không ghi đè.";
    await updateAdminPost(item.id, { ...pick(adminPostInputSchema.shape, current), seo: withFocus(current.seo, item.keyword) }, userId, changeNote(item), current.draftVersion);
  }
  return null;
}

/**
 * Ghi từ khóa chính người vận hành đã duyệt (đặt, đổi, hoặc bỏ). Đi qua service sửa của từng mô-đun (có phiên bản, lịch sử, nhật ký), chỉ đổi seo.focusKeyword;
 * trạng thái xuất bản giữ nguyên (từ khóa chính không hiện trên website). Không gửi replace thì mục đã có từ khóa (người khác vừa đặt) được bỏ qua, không ghi đè.
 */
export async function applyKeywordSuggestions(request: ApplyKeywordsRequest, userId: string, can: (kind: KeywordTargetKind) => boolean, onUnexpected: (error: unknown, id: string) => void): Promise<ApplyKeywordResult[]> {
  const results: ApplyKeywordResult[] = [];
  for (const item of request.items) {
    if (!can(item.kind)) { results.push({ id: item.id, ok: false, message: "Bạn không có quyền sửa mục này." }); continue; }
    try {
      const message = await writeFocusKeyword(item, userId);
      results.push(message ? { id: item.id, ok: false, message } : { id: item.id, ok: true });
    } catch (error) {
      if (error instanceof z.ZodError) results.push({ id: item.id, ok: false, message: "Dữ liệu của mục chưa hợp lệ; mở màn sửa để kiểm tra." });
      else if (error instanceof ContentVersionConflictError) results.push({ id: item.id, ok: false, message: "Mục vừa được người khác sửa; tải lại rồi thử lại." });
      else if (error instanceof ContentLockedError) results.push({ id: item.id, ok: false, message: "Bài viết đang khóa; mở khóa rồi thử lại." });
      else { onUnexpected(error, item.id); results.push({ id: item.id, ok: false, message: "Không lưu được mục này (lỗi máy chủ, đã ghi Nhật ký lỗi)." }); }
    }
  }
  return results;
}
