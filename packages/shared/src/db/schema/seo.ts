import { sql } from "drizzle-orm";
import { date, index, integer, pgTable, text, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";

import { backlinkRelEnum, backlinkStatusEnum } from "./enums";
import { users } from "./identity";
import { timestamps } from "./shared";

// Sổ theo dõi backlink: mỗi dòng là một liên kết từ trang nguồn (website khác) tới một trang của iorder.vn.
// Chỉ ghi liên kết có thật (nhập tay sau khi kiểm hoặc nhập file xuất từ công cụ); không có tính năng tạo hay mua liên kết.
export const backlinks = pgTable(
  "backlinks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    sourceUrl: varchar("source_url", { length: 2000 }).notNull(),
    targetUrl: varchar("target_url", { length: 2000 }).notNull(),
    anchorText: varchar("anchor_text", { length: 500 }),
    rel: backlinkRelEnum("rel").default("follow").notNull(),
    status: backlinkStatusEnum("status").default("pending").notNull(),
    /** Ngày kiểm tra gần nhất (người vận hành mở trang nguồn hoặc theo ngày của file nhập). */
    checkedOn: date("checked_on", { mode: "string" }),
    note: text("note"),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    version: integer("version").default(0).notNull(), ...timestamps(),
  },
  (table) => [
    uniqueIndex("backlinks_source_target_unique").on(sql`lower(${table.sourceUrl})`, sql`lower(${table.targetUrl})`),
    index("backlinks_status_index").on(table.status),
  ],
);
