import { and, count, countDistinct, desc, eq, gt, isNull, lt, sql } from "drizzle-orm";

import { getDb } from "@iorder/shared/db/client";
import { visitorVisits } from "@iorder/shared/db/schema";
import { visitGapMinutes, visitListLimit, visitRetentionDays, type VisitorVisitsOverview } from "./visits.contract";

export type VisitRecord = { ipAddress: string; userAgent: string | null; country: string | null; referrerHost: string | null; path: string };

const minute = 60_000;
const day = 86_400_000;

/** Ghi một trang xem: cùng IP và thiết bị còn trong lượt đang mở (trang trước cách chưa tới 30 phút) thì cộng vào lượt đó, không thì mở lượt mới. */
export function recordVisit(record: VisitRecord, now = new Date(), database = getDb()) {
  return database.transaction(async (tx) => {
    const since = new Date(now.getTime() - visitGapMinutes * minute);
    const [open] = await tx.select({ id: visitorVisits.id }).from(visitorVisits)
      .where(and(eq(visitorVisits.ipAddress, record.ipAddress), record.userAgent === null ? isNull(visitorVisits.userAgent) : eq(visitorVisits.userAgent, record.userAgent), gt(visitorVisits.lastSeenAt, since)))
      .orderBy(desc(visitorVisits.lastSeenAt)).limit(1);
    if (open) {
      await tx.update(visitorVisits).set({ lastPath: record.path, pageViews: sql`${visitorVisits.pageViews} + 1`, lastSeenAt: now }).where(eq(visitorVisits.id, open.id));
      return;
    }
    await tx.insert(visitorVisits).values({ ipAddress: record.ipAddress, userAgent: record.userAgent, country: record.country, referrerHost: record.referrerHost, entryPath: record.path, lastPath: record.path, startedAt: now, lastSeenAt: now });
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
  return { retentionDays: visitRetentionDays, totalVisits: totals?.total ?? 0, uniqueIps: totals?.unique ?? 0, visits };
}
