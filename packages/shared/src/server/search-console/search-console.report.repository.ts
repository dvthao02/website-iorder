import { eq } from "drizzle-orm";

import { getDb } from "@iorder/shared/db/client";
import { auditLogs, siteSettings } from "@iorder/shared/db/schema";

import { parseStoredSetting } from "../settings/stored-setting";
import { searchConsoleIndexReportSchema, type SearchConsoleIndexReport } from "./search-console.contract";

// Kết quả lần gần nhất hỏi Google tình trạng từng trang (màn Google Search Console). Máy chủ ghi, không có version; không chứa token.
const key = "search_console_index_report";
const description = "Tình trạng các trang trên Google (lần kiểm tra gần nhất, từ Search Console)";

export const searchConsoleIndexReportStore = {
  async read(): Promise<SearchConsoleIndexReport | null> {
    const [row] = await getDb().select().from(siteSettings).where(eq(siteSettings.key, key)).limit(1);
    return row ? parseStoredSetting(searchConsoleIndexReportSchema, row.value, key) ?? null : null;
  },
  async save(report: SearchConsoleIndexReport) {
    const value = searchConsoleIndexReportSchema.parse(report);
    await getDb().insert(siteSettings).values({ key, value, description })
      .onConflictDoUpdate({ target: siteSettings.key, set: { value, updatedAt: new Date() } });
  },
};

/** Ghi nhật ký khi gỡ sơ đồ trang cũ khỏi Search Console (thao tác trên tài khoản Google của chủ website). */
export async function recordSitemapRemoval(userId: string, path: string) {
  await getDb().insert(auditLogs).values({ userId, action: "search_console.sitemap_remove", entityType: "site_setting", beforeData: { sitemap: path } });
}
