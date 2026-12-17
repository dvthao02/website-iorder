import { eq } from "drizzle-orm";

import { getDb } from "@iorder/shared/db/client";
import { auditLogs, siteSettings } from "@iorder/shared/db/schema";

import { parseStoredSetting } from "../settings/stored-setting";
import { searchConsoleConnectionSchema } from "./search-console.connect.contract";
import type { SearchConsoleConnectRepository } from "./search-console.connect.service";

// Kết nối "Đăng nhập Google" của Search Console: một khóa site_settings do máy chủ ghi (không chứa token; token nằm trong kho khóa mã hóa).
// Không có version vì chỉ máy chủ ghi (sau khi đăng nhập hoặc mỗi lần chạy các bước tự động).
const connectionKey = "search_console_connection";
const description = "Kết nối Google Search Console bằng tài khoản Google (không chứa token)";

export const searchConsoleConnectRepository: SearchConsoleConnectRepository = {
  async read() {
    const [row] = await getDb().select().from(siteSettings).where(eq(siteSettings.key, connectionKey)).limit(1);
    return row ? parseStoredSetting(searchConsoleConnectionSchema, row.value, connectionKey) : null;
  },

  async save(connection, userId, action) {
    const value = searchConsoleConnectionSchema.parse(connection);
    await getDb().transaction(async (tx) => {
      const [row] = await tx.insert(siteSettings).values({ key: connectionKey, value, description, updatedBy: userId })
        .onConflictDoUpdate({ target: siteSettings.key, set: { value, updatedAt: new Date(), ...userId ? { updatedBy: userId } : {} } }).returning({ id: siteSettings.id });
      if (action && userId) {
        const afterData = action === "connect" ? { email: value.email } : { property: value.property, steps: value.steps, problem: value.problem?.message ?? null };
        await tx.insert(auditLogs).values({ userId, action: `search_console.${action}`, entityType: "site_setting", entityId: row?.id ?? null, afterData });
      }
    });
  },

  async remove(userId) {
    await getDb().transaction(async (tx) => {
      const [row] = await tx.delete(siteSettings).where(eq(siteSettings.key, connectionKey)).returning();
      const email = row ? parseStoredSetting(searchConsoleConnectionSchema, row.value, connectionKey)?.email : undefined;
      await tx.insert(auditLogs).values({ userId, action: "search_console.disconnect", entityType: "site_setting", entityId: row?.id ?? null, beforeData: email ? { email } : null });
    });
  },
};
