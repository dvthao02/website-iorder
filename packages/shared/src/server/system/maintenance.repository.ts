import { and, isNotNull, lte, sql } from "drizzle-orm";

import { getDb } from "@iorder/shared/db/client";
import { auditLogs, mediaAssets } from "@iorder/shared/db/schema";
import type { MaintenanceLine, MaintenanceTask } from "./maintenance.contract";

// Truy vấn của việc dọn dữ liệu từ CMS (xem maintenance.service.ts). Mọi hàm nhận `database` để kiểm trên schema tạm.

const auditActions = { "media-cleanup": "maintenance.media_cleanup", "content-cleanup": "maintenance.content_cleanup" } as const satisfies Record<MaintenanceTask, string>;

const queuedBefore = (before: Date) => and(isNotNull(mediaAssets.deletedAt), lte(mediaAssets.deletedAt, before));

/** Tệp đã xóa khỏi CMS (thùng rác) từ trước mốc `before`: số tệp và tổng dung lượng. */
export async function countQueuedMedia(before: Date, database = getDb()) {
  const [row] = await database.select({ files: sql<number>`count(*)::int`, bytes: sql<string>`coalesce(sum(${mediaAssets.fileSize}), 0)::bigint` }).from(mediaAssets).where(queuedBefore(before));
  return { files: Number(row?.files ?? 0), bytes: Number(row?.bytes ?? 0) };
}

/** Một mẻ tệp trong thùng rác đã quá hạn. `offset` = số tệp đã bỏ qua (giữ lại hoặc xóa lỗi), vì tệp đã xóa hẳn tự biến khỏi danh sách. */
export function listQueuedMedia(before: Date, limit: number, offset: number, database = getDb()) {
  return database.select({ id: mediaAssets.id, storageKey: mediaAssets.storageKey, fileSize: mediaAssets.fileSize }).from(mediaAssets)
    .where(queuedBefore(before)).orderBy(mediaAssets.deletedAt, mediaAssets.id).limit(limit).offset(offset);
}

// Tên bảng cố định trong code (không nhận từ người dùng) nên ghép thẳng vào câu lệnh là an toàn.
const softDeletedTables = [
  ["pages", "Trang"],
  ["posts", "Bài viết"],
  ["offerings", "Sản phẩm / giải pháp / dịch vụ"],
  ["sales_equipment", "Thiết bị"],
  ["redirects", "Chuyển hướng"],
  ["partners", "Đối tác"],
] as const;
const expiredTables = [["sessions", "Phiên đăng nhập hết hạn"], ["builder_previews", "Bản xem trước hết hạn"]] as const;

/** Số dòng nội dung đã xóa mềm quá hạn và dòng tạm hết hạn, theo từng bảng. Không xóa gì. */
export async function countExpiredContent(cutoff: Date, now: Date, database = getDb()): Promise<MaintenanceLine[]> {
  // Tham số thời gian truyền dạng chuỗi ISO rồi ép kiểu: câu lệnh thô của driver không nhận Date trực tiếp.
  const cutoffIso = cutoff.toISOString();
  const nowIso = now.toISOString();
  const lines: MaintenanceLine[] = [];
  for (const [table, label] of softDeletedTables) {
    const [row] = await database.execute(sql`select count(*)::int as total from ${sql.raw(table)} where deleted_at is not null and deleted_at < ${cutoffIso}::timestamptz`);
    lines.push({ label, count: Number((row as { total: number }).total) });
  }
  for (const [table, label] of expiredTables) {
    const [row] = await database.execute(sql`select count(*)::int as total from ${sql.raw(table)} where expires_at < ${nowIso}::timestamptz`);
    lines.push({ label, count: Number((row as { total: number }).total) });
  }
  return lines;
}

/**
 * Xóa hẳn nội dung đã xóa mềm quá hạn và dòng tạm hết hạn trong MỘT giao dịch (hỏng giữa chừng thì không xóa gì). Bản sửa đổi, khối
 * và phân loại đi kèm tự xóa theo khóa ngoại CASCADE. `audit` (có người thao tác) ghi nhật ký hoạt động cùng giao dịch.
 */
export function deleteExpiredContent(cutoff: Date, now: Date, audit: { userId: string; keepDays: number } | null, database = getDb()): Promise<MaintenanceLine[]> {
  const cutoffIso = cutoff.toISOString();
  const nowIso = now.toISOString();
  return database.transaction(async (tx) => {
    const lines: MaintenanceLine[] = [];
    for (const [table, label] of softDeletedTables) {
      const removed = await tx.execute(sql`delete from ${sql.raw(table)} where deleted_at is not null and deleted_at < ${cutoffIso}::timestamptz returning 1`);
      lines.push({ label, count: removed.length });
    }
    for (const [table, label] of expiredTables) {
      const removed = await tx.execute(sql`delete from ${sql.raw(table)} where expires_at < ${nowIso}::timestamptz returning 1`);
      lines.push({ label, count: removed.length });
    }
    if (audit) {
      await tx.insert(auditLogs).values({
        userId: audit.userId, action: auditActions["content-cleanup"], entityType: "maintenance", entityId: null,
        afterData: { keepDays: audit.keepDays, deleted: lines.reduce((sum, line) => sum + line.count, 0) },
      });
    }
    return lines;
  });
}

/** Nhật ký hoạt động cho lần dọn media (xóa tệp trong kho rồi mới xóa dòng, nên không nằm chung giao dịch được). */
export async function recordMediaCleanupAudit(entry: { userId: string; keepDays: number; deleted: number; retained: number; bytes: number }, database = getDb()) {
  await database.insert(auditLogs).values({
    userId: entry.userId, action: auditActions["media-cleanup"], entityType: "maintenance", entityId: null,
    afterData: { keepDays: entry.keepDays, deleted: entry.deleted, retained: entry.retained, bytes: entry.bytes },
  });
}
