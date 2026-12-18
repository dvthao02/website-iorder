import { isNull } from "drizzle-orm";

import { getDb } from "@iorder/shared/db/client";
import { offerings, pages, posts, salesEquipment } from "@iorder/shared/db/schema";
import { getFixedWebsitePage } from "../pages/pages.contract";
import { equipmentPublicPath, offeringPublicPath, pagePublicPath, postPublicPath } from "../shared/content-paths";
import { logger } from "../shared/logger";
import type { AnalyticsOverview } from "./analytics.contract";
import type { AnalyticsReport, AnalyticsSessionDetail } from "./analytics-report";

// Tên nội dung theo đường dẫn công khai, để báo cáo truy cập hiện "Máy POS cảm ứng" thay cho /equipment/may-pos-cam-ung.
// Umami chỉ biết đường dẫn; tên lấy từ CMS (trang tự tạo, bài viết, hướng dẫn, phần mềm/giải pháp, thiết bị), kể cả nội dung đã gỡ
// khỏi website (số liệu cũ vẫn có lượt xem của nó), trừ nội dung trong thùng rác. Trang hệ thống (Trang chủ, Liên hệ…) đã có tên cố định ở CMS.

type TitleLoader = () => Promise<Map<string, string>>;

/** Đường dẫn so khớp: bỏ query, hash và dấu / cuối (trừ trang chủ). */
export function normalizeAnalyticsPath(path: string) {
  const bare = path.split(/[?#]/)[0] || "/";
  return bare.length > 1 ? bare.replace(/\/+$/, "") || "/" : bare;
}

async function loadTitlesFromDb(): Promise<Map<string, string>> {
  const db = getDb();
  const [pageRows, postRows, offeringRows, equipmentRows] = await Promise.all([
    db.select({ title: pages.title, slug: pages.slug }).from(pages).where(isNull(pages.deletedAt)),
    db.select({ title: posts.title, slug: posts.slug, type: posts.type }).from(posts).where(isNull(posts.deletedAt)),
    db.select({ title: offerings.title, slug: offerings.slug, type: offerings.type }).from(offerings).where(isNull(offerings.deletedAt)),
    db.select({ title: salesEquipment.name, slug: salesEquipment.slug }).from(salesEquipment).where(isNull(salesEquipment.deletedAt)),
  ]);
  const titles = new Map<string, string>();
  const add = (path: string | null, title: string) => { const clean = title.trim(); if (path && clean && !titles.has(path)) titles.set(path, clean); };
  for (const row of pageRows) if (!getFixedWebsitePage(row.slug)) add(pagePublicPath(row.slug), row.title);
  for (const row of postRows) add(postPublicPath(row.slug, row.type), row.title);
  for (const row of offeringRows) add(offeringPublicPath(row.slug, row.type), row.title);
  for (const row of equipmentRows) add(equipmentPublicPath(row.slug), row.title);
  return titles;
}

const cacheMilliseconds = 5 * 60_000;

/** Tạo bộ tra tên (tách để kiểm thử với nguồn giả). Bảng tên giữ 5 phút; lần tải lỗi thì lần sau tải lại. */
export function createPageTitles(load: TitleLoader = loadTitlesFromDb, clock: () => number = Date.now) {
  let cache: { expiresAt: number; value: Promise<Map<string, string>> } | null = null;

  async function titlesFor(paths: Iterable<string>): Promise<Record<string, string>> {
    const wanted = [...new Set([...paths].map(normalizeAnalyticsPath))];
    if (!wanted.length) return {};
    const now = clock();
    if (!cache || cache.expiresAt <= now) {
      const value = load();
      const entry = { expiresAt: now + cacheMilliseconds, value };
      cache = entry;
      value.catch(() => { if (cache === entry) cache = null; });
    }
    try {
      const titles = await cache.value;
      return Object.fromEntries(wanted.flatMap((path) => { const title = titles.get(path); return title ? [[path, title]] : []; }));
    } catch (error) {
      // Thiếu tên chỉ làm báo cáo hiện đường dẫn như trước, không làm hỏng số liệu.
      logger.warn("Không tra được tên nội dung cho báo cáo truy cập.", { error });
      return {};
    }
  }

  return {
    titlesFor,
    /** Báo cáo theo tab: gắn tên cho trang ở Tổng quan (Top trang) và tab Nội dung. */
    async withReportTitles(report: AnalyticsReport): Promise<AnalyticsReport> {
      if (report.connection !== "connected") return report;
      const { data } = report;
      const items = data.section === "overview" ? data.topPages : data.section === "content" ? [...data.pages, ...data.entries, ...data.exits] : [];
      if (!items.length) return report;
      return { ...report, pageTitles: await titlesFor(items.map((item) => item.value)) };
    },
    /** Số liệu ở Bảng điều khiển: gắn tên cho Trang xem nhiều nhất. */
    async withOverviewTitles(overview: AnalyticsOverview): Promise<AnalyticsOverview> {
      if (overview.connection !== "connected" || !overview.topPages.length) return overview;
      return { ...overview, pageTitles: await titlesFor(overview.topPages.map((page) => page.path)) };
    },
    /** Hành trình một phiên: gắn tên cho các trang đã xem. */
    async withSessionTitles(session: AnalyticsSessionDetail): Promise<AnalyticsSessionDetail> {
      const paths = session.steps.filter((step) => !step.event).map((step) => step.path);
      if (!paths.length) return session;
      return { ...session, pageTitles: await titlesFor(paths) };
    },
  };
}

const shared = createPageTitles();
export const withReportPageTitles = shared.withReportTitles;
export const withOverviewPageTitles = shared.withOverviewTitles;
export const withSessionPageTitles = shared.withSessionTitles;
