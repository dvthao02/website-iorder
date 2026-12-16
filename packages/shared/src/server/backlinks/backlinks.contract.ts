import { z } from "zod";

// Sổ theo dõi backlink (CMS › Backlink). Chỉ ghi liên kết có thật: nhập tay sau khi kiểm, hoặc nhập file xuất từ công cụ
// (Google Search Console › Liên kết, Ahrefs, Semrush, Moz…). Không có chức năng tạo, mua hay trao đổi liên kết.

export const backlinkStatuses = ["pending", "active", "lost", "broken"] as const;
export const backlinkRels = ["follow", "nofollow", "ugc", "sponsored"] as const;
export type BacklinkStatus = (typeof backlinkStatuses)[number];
export type BacklinkRel = (typeof backlinkRels)[number];

export const backlinkStatusLabels: Record<BacklinkStatus, string> = { pending: "Chờ kiểm tra", active: "Đang hoạt động", lost: "Đã mất", broken: "Trang đích lỗi" };
export const backlinkRelLabels: Record<BacklinkRel, string> = { follow: "Follow", nofollow: "Nofollow", ugc: "UGC", sponsored: "Tài trợ" };

const httpUrl = z.string().trim().min(1, "Nhập địa chỉ đầy đủ, bắt đầu bằng http:// hoặc https://.").max(2000).url("Nhập địa chỉ đầy đủ, bắt đầu bằng http:// hoặc https://.")
  .refine(value => /^https?:\/\//i.test(value), "Nhập địa chỉ đầy đủ, bắt đầu bằng http:// hoặc https://.");

export const backlinkInputSchema = z.object({
  sourceUrl: httpUrl,
  targetUrl: httpUrl,
  anchorText: z.string().trim().max(500).nullable().transform(value => value || null),
  rel: z.enum(backlinkRels),
  status: z.enum(backlinkStatuses),
  checkedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày kiểm tra theo dạng năm-tháng-ngày.").nullable(),
  note: z.string().trim().max(2000).nullable().transform(value => value || null),
}).strict().refine(value => value.sourceUrl.toLowerCase() !== value.targetUrl.toLowerCase(), { path: ["targetUrl"], message: "Trang nguồn và trang đích phải khác nhau." });

export type BacklinkInput = z.infer<typeof backlinkInputSchema>;
export type Backlink = BacklinkInput & { id: string; version: number; updatedAt: string };

export const backlinkWriteRequestSchema = z.object({ id: z.string().uuid().nullable(), values: z.unknown(), expectedVersion: z.number().int().nonnegative().optional() }).strict();

/** Tên miền của một URL, bỏ www. (để gom theo website nguồn). */
export function backlinkDomain(url: string) {
  try { return new URL(url).hostname.toLowerCase().replace(/^www\./, ""); } catch { return ""; }
}

// ---- Nhập file từ công cụ thật -------------------------------------------------------------------------------------

/** Tên cột các công cụ hay dùng (so sau khi bỏ dấu, chữ thường, bỏ ký tự lạ). */
const columnAliases: Record<"sourceUrl" | "targetUrl" | "anchorText" | "rel" | "status" | "checkedOn" | "note", readonly string[]> = {
  sourceUrl: ["trang nguon", "url nguon", "source url", "source", "referring page url", "referring page", "linking page", "linking pages", "from url", "page url", "source page"],
  targetUrl: ["trang dich", "url dich", "target url", "target", "target page", "to url", "destination", "your page", "url"],
  anchorText: ["anchor", "anchor text", "van ban neo", "chu neo", "text"],
  rel: ["rel", "loai lien ket", "nofollow", "link type", "type", "follow"],
  status: ["trang thai", "status", "lost status"],
  checkedOn: ["ngay kiem tra", "checked on", "last seen", "last check", "last crawled", "date", "first seen"],
  note: ["ghi chu", "note", "notes"],
};

const headerKey = (value: string) => value.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/[^a-z0-9]+/g, " ").trim();

export function mapBacklinkColumns(header: readonly string[]) {
  const keys = header.map(headerKey);
  const result: Partial<Record<keyof typeof columnAliases, number>> = {};
  for (const [field, aliases] of Object.entries(columnAliases) as Array<[keyof typeof columnAliases, readonly string[]]>) {
    const index = aliases.map(alias => keys.indexOf(alias)).find(found => found >= 0);
    if (index !== undefined) result[field] = index;
  }
  return result;
}

function relCell(raw: string): BacklinkRel {
  const key = headerKey(raw);
  if (!key || key === "follow" || key === "dofollow" || key === "false" || key === "no" || key === "khong") return "follow";
  if (key.includes("sponsored") || key.includes("tai tro")) return "sponsored";
  if (key.includes("ugc")) return "ugc";
  return "nofollow"; // "nofollow", "true" (cột Nofollow của Ahrefs/Semrush), "có"
}

function statusCell(raw: string, fallback: BacklinkStatus): BacklinkStatus {
  const key = headerKey(raw);
  if (!key) return fallback;
  if (/(lost|mat|removed|deleted)/.test(key)) return "lost";
  if (/(broken|loi|404|error)/.test(key)) return "broken";
  if (/(active|live|hoat dong|new|found|ok)/.test(key)) return "active";
  if (/(pending|cho)/.test(key)) return "pending";
  return fallback;
}

function dateCell(raw: string): string | null {
  const value = raw.trim();
  const iso = value.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const vn = value.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})/);
  if (vn) return `${vn[3]}-${vn[2]!.padStart(2, "0")}-${vn[1]!.padStart(2, "0")}`;
  return null;
}

export type BacklinkImportRow = { row: number; values?: BacklinkInput; errors: string[] };

/**
 * Đọc bảng (dòng đầu là tiêu đề) thành các backlink. Thiếu cột trang nguồn hoặc trang đích thì báo lỗi cả file.
 * Trạng thái mặc định "Đang hoạt động" vì file xuất từ công cụ chỉ liệt kê liên kết đang thấy; ngày kiểm tra mặc định là `today`.
 */
export function parseBacklinkTable(table: readonly (readonly string[])[], today: string): { fileError?: string; rows: BacklinkImportRow[] } {
  const [header, ...body] = table;
  if (!header) return { fileError: "File trống.", rows: [] };
  const columns = mapBacklinkColumns(header);
  if (columns.sourceUrl === undefined || columns.targetUrl === undefined) return { fileError: "Không thấy cột trang nguồn và trang đích (ví dụ \"Trang nguồn\", \"Trang đích\" hoặc \"Source URL\", \"Target URL\").", rows: [] };
  const cell = (row: readonly string[], index: number | undefined) => (index === undefined ? "" : String(row[index] ?? "").trim());
  const rows: BacklinkImportRow[] = [];
  body.forEach((row, offset) => {
    if (row.every(value => !String(value ?? "").trim())) return;
    const candidate = {
      sourceUrl: cell(row, columns.sourceUrl), targetUrl: cell(row, columns.targetUrl), anchorText: cell(row, columns.anchorText) || null,
      rel: relCell(cell(row, columns.rel)), status: statusCell(cell(row, columns.status), "active"),
      checkedOn: dateCell(cell(row, columns.checkedOn)) ?? today, note: cell(row, columns.note) || null,
    };
    const parsed = backlinkInputSchema.safeParse(candidate);
    rows.push(parsed.success ? { row: offset + 2, values: parsed.data, errors: [] } : { row: offset + 2, errors: [...new Set(parsed.error.issues.map(issue => issue.message))] });
  });
  return { rows };
}
