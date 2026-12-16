import { and, asc, eq, sql } from "drizzle-orm";
import { getDb } from "@iorder/shared/db/client";
import { auditLogs, backlinks } from "@iorder/shared/db/schema";
import { assertContentVersion, ContentVersionConflictError } from "../shared/content-version";
import { readTable } from "../data-transfer/tabular";
import { backlinkDomain, backlinkInputSchema, parseBacklinkTable, type Backlink, type BacklinkInput } from "./backlinks.contract";

type Row = typeof backlinks.$inferSelect;
const toBacklink = (row: Row): Backlink => ({
  id: row.id, version: row.version, updatedAt: row.updatedAt.toISOString(),
  sourceUrl: row.sourceUrl, targetUrl: row.targetUrl, anchorText: row.anchorText, rel: row.rel, status: row.status, checkedOn: row.checkedOn, note: row.note,
});

export class BacklinkDuplicateError extends Error {
  constructor() { super("Liên kết từ trang nguồn này tới trang đích này đã có trong danh sách."); this.name = "BacklinkDuplicateError"; }
}

const sameLink = (input: Pick<BacklinkInput, "sourceUrl" | "targetUrl">) =>
  and(sql`lower(${backlinks.sourceUrl}) = lower(${input.sourceUrl})`, sql`lower(${backlinks.targetUrl}) = lower(${input.targetUrl})`);

export async function listBacklinks(): Promise<Backlink[]> {
  const rows = await getDb().select().from(backlinks).orderBy(asc(backlinks.sourceUrl), asc(backlinks.targetUrl));
  return rows.map(toBacklink);
}

/** Tạo (id null) hoặc sửa một backlink, có kiểm phiên bản và ghi nhật ký. */
export async function writeBacklink(id: string | null, raw: unknown, userId: string, expectedVersion?: number): Promise<Backlink> {
  const values = backlinkInputSchema.parse(raw);
  return getDb().transaction(async tx => {
    const [duplicate] = await tx.select({ id: backlinks.id }).from(backlinks).where(sameLink(values)).limit(1);
    if (duplicate && duplicate.id !== id) throw new BacklinkDuplicateError();
    if (!id) {
      const [created] = await tx.insert(backlinks).values({ ...values, createdBy: userId }).returning();
      await tx.insert(auditLogs).values({ userId, action: "backlink.create", entityType: "backlink", entityId: created!.id, beforeData: null, afterData: values });
      return toBacklink(created!);
    }
    const [before] = await tx.select().from(backlinks).where(eq(backlinks.id, id)).for("update");
    if (!before) throw new ContentVersionConflictError();
    if (expectedVersion !== undefined) assertContentVersion(before.version, expectedVersion);
    const [after] = await tx.update(backlinks).set({ ...values, version: before.version + 1, updatedAt: new Date() }).where(eq(backlinks.id, id)).returning();
    await tx.insert(auditLogs).values({ userId, action: "backlink.update", entityType: "backlink", entityId: id, beforeData: toBacklink(before), afterData: values });
    return toBacklink(after!);
  });
}

export async function deleteBacklink(id: string, userId: string, expectedVersion?: number) {
  return getDb().transaction(async tx => {
    const [before] = await tx.select().from(backlinks).where(eq(backlinks.id, id)).for("update");
    if (!before) return false;
    if (expectedVersion !== undefined) assertContentVersion(before.version, expectedVersion);
    await tx.delete(backlinks).where(eq(backlinks.id, id));
    await tx.insert(auditLogs).values({ userId, action: "backlink.delete", entityType: "backlink", entityId: id, beforeData: toBacklink(before), afterData: null });
    return true;
  });
}

export type BacklinkImportPreview = {
  fileError?: string;
  total: number; create: number; update: number; unchanged: number;
  errors: Array<{ row: number; messages: string[] }>;
  domains: number;
};

const same = (row: Row, values: BacklinkInput) => row.anchorText === values.anchorText && row.rel === values.rel && row.status === values.status && row.checkedOn === values.checkedOn && (values.note === null || row.note === values.note);
const keyOf = (values: Pick<BacklinkInput, "sourceUrl" | "targetUrl">) => `${values.sourceUrl.toLowerCase()} ${values.targetUrl.toLowerCase()}`;

function planImport(file: { name: string; bytes: Buffer; sheetName?: string }, existing: Row[], today: string) {
  const parsed = parseBacklinkTable(readTable(file), today);
  const byKey = new Map(existing.map(row => [keyOf(row), row]));
  const seen = new Map<string, number>();
  const errors: BacklinkImportPreview["errors"] = [];
  const writes: Array<{ values: BacklinkInput; existing?: Row }> = [];
  let unchanged = 0;
  for (const row of parsed.rows) {
    if (!row.values) { errors.push({ row: row.row, messages: row.errors }); continue; }
    const key = keyOf(row.values);
    if (seen.has(key)) { errors.push({ row: row.row, messages: [`Trùng liên kết với dòng ${seen.get(key)}.`] }); continue; }
    seen.set(key, row.row);
    const current = byKey.get(key);
    // Ghi chú trống trong file không xóa ghi chú đang có.
    const values = current && row.values.note === null ? { ...row.values, note: current.note } : row.values;
    if (current && same(current, values)) { unchanged += 1; continue; }
    writes.push({ values, existing: current });
  }
  const preview: BacklinkImportPreview = {
    ...(parsed.fileError ? { fileError: parsed.fileError } : {}),
    total: parsed.rows.length, create: writes.filter(item => !item.existing).length, update: writes.filter(item => item.existing).length, unchanged, errors,
    domains: new Set([...seen.keys()].map(key => backlinkDomain(key.split(" ")[0] ?? ""))).size,
  };
  return { preview, writes };
}

export async function previewBacklinkImport(file: { name: string; bytes: Buffer; sheetName?: string }, today: string) {
  return planImport(file, await getDb().select().from(backlinks), today).preview;
}

/** Ghi các dòng hợp lệ (thêm mới hoặc cập nhật theo cặp trang nguồn–trang đích) trong một transaction; dòng lỗi bỏ qua và báo lại. Không xóa dòng vắng mặt. */
export async function applyBacklinkImport(file: { name: string; bytes: Buffer; sheetName?: string }, today: string, userId: string) {
  return getDb().transaction(async tx => {
    const existing = await tx.select().from(backlinks).for("update");
    const { preview, writes } = planImport(file, existing, today);
    if (preview.fileError) return preview;
    for (const item of writes) {
      if (item.existing) await tx.update(backlinks).set({ ...item.values, version: item.existing.version + 1, updatedAt: new Date() }).where(eq(backlinks.id, item.existing.id));
      else await tx.insert(backlinks).values({ ...item.values, createdBy: userId });
    }
    if (writes.length) await tx.insert(auditLogs).values({ userId, action: "backlink.import", entityType: "backlink", entityId: null, beforeData: null, afterData: { file: file.name.slice(0, 200), created: preview.create, updated: preview.update, skipped: preview.errors.length } });
    return preview;
  });
}
