import { and, asc, count, countDistinct, desc, eq, gt, gte, ilike, inArray, isNull, lt, max, min, or, sql, type SQL } from "drizzle-orm";

import { getDb } from "@iorder/shared/db/client";
import { visitorVisits } from "@iorder/shared/db/schema";
import { dayStart } from "../analytics/analytics-query";
import { describeVisitDevice, modelCodesByName } from "./device-name";
import { visitExportLimit, visitGapMinutes, visitListLimit, visitRetentionDays, type VisitLogPage, type VisitLogQuery, type VisitorVisitsOverview } from "./visits.contract";

export type VisitRecord = { ipAddress: string; userAgent: string | null; deviceModel: string | null; osVersion: string | null; country: string | null; referrerHost: string | null; path: string };

const minute = 60_000;
const day = 86_400_000;

const withDevice = (row: typeof visitorVisits.$inferSelect) => ({ ...row, device: describeVisitDevice(row.userAgent, row.deviceModel, row.osVersion) });

/** Ghi một trang xem: cùng IP và thiết bị còn trong lượt đang mở (trang trước cách chưa tới 30 phút) thì cộng vào lượt đó, không thì mở lượt mới. */
export function recordVisit(record: VisitRecord, now = new Date(), database = getDb()) {
  return database.transaction(async (tx) => {
    const since = new Date(now.getTime() - visitGapMinutes * minute);
    const [open] = await tx.select({ id: visitorVisits.id }).from(visitorVisits)
      .where(and(eq(visitorVisits.ipAddress, record.ipAddress), record.userAgent === null ? isNull(visitorVisits.userAgent) : eq(visitorVisits.userAgent, record.userAgent), record.deviceModel === null ? isNull(visitorVisits.deviceModel) : eq(visitorVisits.deviceModel, record.deviceModel), gt(visitorVisits.lastSeenAt, since)))
      .orderBy(desc(visitorVisits.lastSeenAt)).limit(1);
    if (open) {
      await tx.update(visitorVisits).set({ lastPath: record.path, pageViews: sql`${visitorVisits.pageViews} + 1`, lastSeenAt: now }).where(eq(visitorVisits.id, open.id));
      return;
    }
    await tx.insert(visitorVisits).values({ ipAddress: record.ipAddress, userAgent: record.userAgent, deviceModel: record.deviceModel, osVersion: record.osVersion, country: record.country, referrerHost: record.referrerHost, entryPath: record.path, lastPath: record.path, startedAt: now, lastSeenAt: now });
  });
}

/** Xóa lượt quá thời gian giữ IP (có chỉ mục theo lần cuối nên nhanh). Trả số dòng đã xóa. */
export async function pruneVisits(now = new Date(), database = getDb()) {
  const removed = await database.delete(visitorVisits).where(lt(visitorVisits.lastSeenAt, new Date(now.getTime() - visitRetentionDays * day))).returning({ id: visitorVisits.id });
  return removed.length;
}

/** Các lượt mới nhất và số liệu tổng, cho CMS. */
export async function getVisitorVisitsOverview(database = getDb()): Promise<VisitorVisitsOverview> {
  const [visits, [totals]] = await Promise.all([
    database.select().from(visitorVisits).orderBy(desc(visitorVisits.lastSeenAt)).limit(visitListLimit),
    database.select({ total: count(), unique: countDistinct(visitorVisits.ipAddress) }).from(visitorVisits),
  ]);
  return { retentionDays: visitRetentionDays, totalVisits: totals?.total ?? 0, uniqueIps: totals?.unique ?? 0, visits: visits.map(withDevice) };
}

const dayMilliseconds = 86_400_000;
const escapeLike = (value: string) => value.replace(/[\\%_]/g, (character) => `\\${character}`);

function logConditions(query: Pick<VisitLogQuery, "search" | "country" | "from" | "to">): SQL | undefined {
  const conditions: SQL[] = [];
  if (query.search) {
    const pattern = `%${escapeLike(query.search)}%`;
    const codes = modelCodesByName(query.search);
    const match = or(ilike(visitorVisits.deviceModel, pattern), codes.length ? inArray(sql`upper(${visitorVisits.deviceModel})`, codes) : undefined, ilike(visitorVisits.ipAddress, pattern), ilike(visitorVisits.entryPath, pattern), ilike(visitorVisits.lastPath, pattern), ilike(visitorVisits.referrerHost, pattern), ilike(visitorVisits.userAgent, pattern));
    if (match) conditions.push(match);
  }
  if (query.country) conditions.push(eq(visitorVisits.country, query.country));
  if (query.from) conditions.push(gte(visitorVisits.lastSeenAt, new Date(dayStart(query.from))));
  if (query.to) conditions.push(lt(visitorVisits.lastSeenAt, new Date(dayStart(query.to) + dayMilliseconds)));
  return conditions.length ? and(...conditions) : undefined;
}

const sortColumns = { last: visitorVisits.lastSeenAt, started: visitorVisits.startedAt, ip: visitorVisits.ipAddress, country: visitorVisits.country, views: visitorVisits.pageViews } as const;

/** Nhật ký IP phân trang ở máy chủ: tìm theo IP/trang/nguồn/thiết bị, lọc quốc gia và ngày, sắp xếp theo cột. Thứ tự phụ theo id để trang ổn định khi các dòng trùng giá trị. */
export async function searchVisitorVisits(query: VisitLogQuery, database = getDb()): Promise<VisitLogPage> {
  const where = logConditions(query);
  const column = sortColumns[query.sort];
  const order = query.dir === "asc" ? asc(column) : desc(column);
  const [rows, [totals], [bounds]] = await Promise.all([
    database.select().from(visitorVisits).where(where).orderBy(order, desc(visitorVisits.id)).limit(query.pageSize).offset((query.page - 1) * query.pageSize),
    database.select({ total: count(), unique: countDistinct(visitorVisits.ipAddress) }).from(visitorVisits).where(where),
    database.select({ first: min(visitorVisits.startedAt), last: max(visitorVisits.lastSeenAt) }).from(visitorVisits),
  ]);
  return { rows: rows.map(withDevice), total: totals?.total ?? 0, uniqueIps: totals?.unique ?? 0, page: query.page, pageSize: query.pageSize, retentionDays: visitRetentionDays, firstSeen: bounds?.first ? new Date(bounds.first).toISOString() : null, lastSeen: bounds?.last ? new Date(bounds.last).toISOString() : null };
}

/** Các dòng khớp bộ lọc để xuất CSV (tối đa `visitExportLimit`, cùng thứ tự sắp xếp với bảng). */
export async function exportVisitorVisits(query: VisitLogQuery, database = getDb()) {
  const column = sortColumns[query.sort];
  const rows = await database.select().from(visitorVisits).where(logConditions(query)).orderBy(query.dir === "asc" ? asc(column) : desc(column), desc(visitorVisits.id)).limit(visitExportLimit);
  return rows.map(withDevice);
}
