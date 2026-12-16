import type { CmsActor } from "../auth/permissions";
import { z } from "zod";
import { getEquipmentPage } from "../equipment/equipment.service";
import { getAdminOfferingSummariesPage } from "../offerings/offerings.service";
import { publicPostTypeSchema } from "../posts/posts.contract";
import { getAdminPostSummariesPage } from "../posts/posts.service";
import { getPartnersPage, getTestimonialsPage } from "../supporting/supporting.service";
import { branchSiteIdPattern } from "../shared/branch-site-paths";
import { buildXlsx } from "../shared/xlsx";
import type { TransferDatasetId } from "./data-transfer.contract";
import { equipmentGroupTransfer, equipmentTransfer } from "./equipment.transfer";
import { offeringTransfer } from "./offerings.transfer";
import { categoryTransfer, postTransfer, tagTransfer } from "./posts.transfer";
import { redirectTransfer } from "./redirects.transfer";
import { partnerTransfer, testimonialTransfer } from "./supporting.transfer";
import { buildCsv, readTable, TabularFileError } from "./tabular";
import { applyImport, exportRows, planImport, type ImportNewGroup, type TransferDataset, type TransferItem } from "./transfer";

// Mỗi request một bộ dữ liệu mới (bộ dữ liệu giữ bảng tra nạp trong load(), không dùng chung giữa request).
function withDataset<R>(id: TransferDatasetId, run: <TItem extends TransferItem, TContext>(dataset: TransferDataset<TItem, TContext>) => R, actor?: CmsActor): R {
  switch (id) {
    case "equipment": return run(equipmentTransfer(actor));
    case "equipment-groups": return run(equipmentGroupTransfer());
    case "offerings-software": return run(offeringTransfer("software"));
    case "offerings-solution": return run(offeringTransfer("solution"));
    case "posts": return run(postTransfer("posts", actor));
    case "guides": return run(postTransfer("guides", actor));
    case "categories": return run(categoryTransfer());
    case "tags": return run(tagTransfer());
    case "partners": return run(partnerTransfer());
    case "testimonials": return run(testimonialTransfer());
    case "redirects": return run(redirectTransfer());
  }
}

// Bộ lọc của các danh sách phân trang ở máy chủ (cùng tên tham số với API danh sách); khóa lạ bị bỏ qua.
const exportFilterSchema = z.object({
  query: z.string().trim().max(160).default(""),
  status: z.enum(["draft", "review", "scheduled", "published", "archived"]).optional().catch(undefined),
  type: publicPostTypeSchema.optional().catch(undefined),
  categoryId: z.string().uuid().optional().catch(undefined),
  tagId: z.string().uuid().optional().catch(undefined),
  groupId: z.string().uuid().optional().catch(undefined),
  site: z.union([z.literal("main"), z.string().regex(branchSiteIdPattern)]).optional().catch(undefined),
  visibility: z.enum(["all", "enabled", "disabled"]).optional().catch(undefined),
  partnerKind: z.enum(["all", "partner", "customer"]).optional().catch(undefined),
});

/** Gom mã của mọi trang kết quả (100 dòng một lần, tối đa 5.000 mục). */
async function collectIds(fetchPage: (page: number) => Promise<{ items: { id: string }[]; totalPages: number }>) {
  const ids: string[] = [];
  for (let page = 1; page <= 50; page++) {
    const result = await fetchPage(page);
    ids.push(...result.items.map((item) => item.id));
    if (page >= result.totalPages) break;
  }
  return ids;
}

/** Mã các mục khớp bộ lọc của danh sách, dùng đúng hàm truy vấn của danh sách nên số mục xuất khớp số trên màn. */
export async function filteredExportIds(id: TransferDatasetId, raw: Record<string, string>) {
  const filter = exportFilterSchema.parse(raw);
  const list = { pageSize: 100, query: filter.query };
  switch (id) {
    case "posts": return collectIds((page) => getAdminPostSummariesPage({ ...list, page, status: filter.status, type: filter.type === "guide" ? undefined : filter.type, excludeType: "guide", categoryId: filter.categoryId, tagId: filter.tagId }));
    case "guides": return collectIds((page) => getAdminPostSummariesPage({ ...list, page, status: filter.status, type: "guide", categoryId: filter.categoryId, tagId: filter.tagId }));
    case "offerings-software":
    case "offerings-solution": return collectIds((page) => getAdminOfferingSummariesPage({ ...list, page, status: filter.status, type: id === "offerings-software" ? "software" : "solution" }));
    case "equipment": return collectIds((page) => getEquipmentPage({ ...list, page, status: filter.status, groupId: filter.groupId, site: filter.site as Parameters<typeof getEquipmentPage>[0]["site"] }));
    case "partners": return collectIds((page) => getPartnersPage({ ...list, page, visibility: filter.visibility, partnerKind: filter.partnerKind }));
    case "testimonials": return collectIds((page) => getTestimonialsPage({ ...list, page, visibility: filter.visibility }));
    // Các bảng còn lại lọc ngay trong trình duyệt: CMS gửi kèm danh sách mục.
    default: throw new TabularFileError("Bảng này cần gửi danh sách mục đang lọc để xuất.");
  }
}

export async function exportDataset(id: TransferDatasetId, format: "xlsx" | "csv", ids?: readonly string[]) {
  return withDataset(id, async (dataset) => {
    const loaded = (await dataset.load()).items;
    const wanted = ids ? new Set(ids) : null;
    const items = wanted ? loaded.filter((item) => wanted.has(item.id)) : loaded;
    if (wanted && !items.length) throw new TabularFileError("Không còn mục nào để xuất (có thể vừa bị xóa hoặc đổi). Hãy tải lại danh sách.");
    const table = exportRows(dataset.fields, items);
    if (format === "xlsx" && table.rows.some((row) => row.some((cell) => typeof cell === "string" && cell.length > 32767))) throw new TabularFileError("Có ô dài hơn giới hạn của Excel. Hãy xuất CSV để giữ đầy đủ nội dung.");
    const day = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" });
    const fileName = `${dataset.fileName}-${day}.${format}`;
    return format === "xlsx"
      ? { body: buildXlsx(dataset.label, table.headers.map((header, index) => ({ header, width: table.widths[index] })), table.rows), contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", fileName, rows: items.length }
      : { body: buildCsv(table.headers, table.rows), contentType: "text/csv; charset=utf-8", fileName, rows: items.length };
  });
}

export async function previewImport(id: TransferDatasetId, file: { name: string; bytes: Buffer; sheetName?: string }, actor: CmsActor) {
  const table = readTable(file);
  return withDataset(id, async (dataset) => (await planImport(dataset, table, actor)).plan, actor);
}

export async function applyImportFile(id: TransferDatasetId, file: { name: string; bytes: Buffer; sheetName?: string }, expected: Record<string, number | null>, actor: CmsActor & { userId: string }, expectedGroups?: ImportNewGroup[]) {
  const table = readTable(file);
  return withDataset(id, (dataset) => applyImport(dataset, table, expected, actor, expectedGroups), actor);
}
