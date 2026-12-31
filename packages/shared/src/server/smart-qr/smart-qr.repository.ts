import { and, desc, eq, gte, isNull, sql } from "drizzle-orm";

import { getDb } from "@iorder/shared/db/client";
import { auditLogs, mediaAssets, smartQrCodes, smartQrScans } from "@iorder/shared/db/schema";
import { assertContentVersion } from "../shared/content-version";
import type { SmartQrCreate, SmartQrDevice, SmartQrSystem, SmartQrValues } from "./smart-qr.contract";

type Row = typeof smartQrCodes.$inferSelect;
/** Phần ghi vào nhật ký hoạt động. */
const auditValues = ({ name, slug, androidUrl, iosUrl, defaultUrl, isEnabled, logoMediaId, style }: Row) => ({ name, slug, androidUrl, iosUrl, defaultUrl, isEnabled, logoMediaId, style });

const scanTotal = sql<number>`coalesce((select sum(${smartQrScans.scans}) from ${smartQrScans} where ${smartQrScans.qrId} = ${smartQrCodes.id}), 0)`.mapWith(Number);
const selectWithDetails = (database = getDb()) => database.select({ row: smartQrCodes, logoKey: mediaAssets.storageKey, scans: scanTotal }).from(smartQrCodes)
  .leftJoin(mediaAssets, and(eq(smartQrCodes.logoMediaId, mediaAssets.id), isNull(mediaAssets.deletedAt)));

export const listSmartQrRows = (database = getDb()) => selectWithDetails(database).orderBy(desc(smartQrCodes.createdAt), desc(smartQrCodes.id));

export async function findSmartQrRow(id: string, database = getDb()) {
  const [found] = await selectWithDetails(database).where(eq(smartQrCodes.id, id)).limit(1);
  return found;
}

export async function findSmartQrTarget(slug: string, database = getDb()) {
  const [found] = await database.select({ id: smartQrCodes.id, isEnabled: smartQrCodes.isEnabled, androidUrl: smartQrCodes.androidUrl, iosUrl: smartQrCodes.iosUrl, defaultUrl: smartQrCodes.defaultUrl })
    .from(smartQrCodes).where(eq(smartQrCodes.slug, slug)).limit(1);
  return found ?? null;
}

export function insertSmartQr(values: SmartQrCreate, userId: string, database = getDb()) {
  return database.transaction(async (tx) => {
    const [created] = await tx.insert(smartQrCodes).values({ ...values, createdBy: userId }).returning();
    await tx.insert(auditLogs).values({ userId, action: "smart_qr.create", entityType: "smart_qr", entityId: created!.id, beforeData: null, afterData: auditValues(created!) });
    return created!.id;
  });
}

/** false khi mã không còn; sai phiên bản thì ném ContentVersionConflictError. */
export function updateSmartQrRow(id: string, values: SmartQrValues, expectedVersion: number, userId: string, database = getDb()) {
  return database.transaction(async (tx) => {
    const [before] = await tx.select().from(smartQrCodes).where(eq(smartQrCodes.id, id)).for("update");
    if (!before) return false;
    assertContentVersion(before.version, expectedVersion);
    const [after] = await tx.update(smartQrCodes).set({ ...values, version: before.version + 1, updatedAt: new Date() }).where(eq(smartQrCodes.id, id)).returning();
    await tx.insert(auditLogs).values({ userId, action: "smart_qr.update", entityType: "smart_qr", entityId: id, beforeData: auditValues(before), afterData: auditValues(after!) });
    return true;
  });
}

/** Xóa hẳn mã kèm số lượt quét (khóa ngoại cascade). */
export function deleteSmartQrRow(id: string, expectedVersion: number, userId: string, database = getDb()) {
  return database.transaction(async (tx) => {
    const [before] = await tx.select().from(smartQrCodes).where(eq(smartQrCodes.id, id)).for("update");
    if (!before) return false;
    assertContentVersion(before.version, expectedVersion);
    await tx.delete(smartQrCodes).where(eq(smartQrCodes.id, id));
    await tx.insert(auditLogs).values({ userId, action: "smart_qr.delete", entityType: "smart_qr", entityId: id, beforeData: auditValues(before), afterData: null });
    return true;
  });
}

/** Cộng một lượt vào ô đếm của giờ đó; hai lượt cùng lúc không mất số vì cộng ngay trong câu lệnh. */
export async function countSmartQrScan(scan: { qrId: string; hour: Date; system: SmartQrSystem; device: SmartQrDevice }, database = getDb()) {
  await database.insert(smartQrScans).values({ ...scan, scans: 1 })
    .onConflictDoUpdate({ target: [smartQrScans.qrId, smartQrScans.hour, smartQrScans.system, smartQrScans.device], set: { scans: sql`${smartQrScans.scans} + 1` } });
}

export const listSmartQrScans = (qrId: string, since: Date, database = getDb()) => database
  .select({ hour: smartQrScans.hour, system: smartQrScans.system, device: smartQrScans.device, scans: smartQrScans.scans })
  .from(smartQrScans).where(and(eq(smartQrScans.qrId, qrId), gte(smartQrScans.hour, since)));
