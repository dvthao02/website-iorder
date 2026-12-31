import { bigint, boolean, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";

import { users } from "./identity";
import { timestamps } from "./shared";

// Landing page chạy tên miền riêng (ProEVC ở proevc.vn…): mã nguồn tĩnh do người vận hành tải lên, tệp nằm trong kho S3 theo mã băm nội dung.
// Mọi cột jsonb đọc qua schema ở server/landing-sites/landing-sites.contract.ts.
export const landingSites = pgTable(
  "landing_sites",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    /** Mã cố định trong địa chỉ CMS (/admin/landing-sites/proevc). */
    code: varchar("code", { length: 40 }).notNull(),
    name: varchar("name", { length: 120 }).notNull(),
    /** Tên miền gốc, không có www. */
    domain: varchar("domain", { length: 253 }),
    isEnabled: boolean("is_enabled").default(false).notNull(),
    /** Mã nguồn đang sửa: [{ path, sha256, size }]. */
    draftFiles: jsonb("draft_files").default([]).notNull(),
    /** Số của phiên bản đang chạy trong landing_site_releases; null là chưa xuất bản lần nào. */
    liveReleaseNumber: integer("live_release_number"),
    /** Đường dẫn trên iorder.vn chuyển sang landing: ["/proevc"]. */
    entryPaths: jsonb("entry_paths").default([]).notNull(),
    /** Chuyển hướng từ landing đi nơi khác: [{ from, to, statusCode }]. */
    redirectRules: jsonb("redirect_rules").default([]).notNull(),
    notFoundMode: varchar("not_found_mode", { length: 20 }).default("not_found").notNull(),
    domainCheck: jsonb("domain_check"),
    domainVerifiedAt: timestamp("domain_verified_at", { withTimezone: true }),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    version: integer("version").default(0).notNull(), ...timestamps(),
  },
  (table) => [uniqueIndex("landing_sites_code_unique").on(table.code), uniqueIndex("landing_sites_domain_unique").on(table.domain)],
);

export const landingSiteReleases = pgTable(
  "landing_site_releases",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    siteId: uuid("site_id").notNull().references(() => landingSites.id, { onDelete: "cascade" }),
    number: integer("number").notNull(),
    files: jsonb("files").notNull(),
    totalBytes: bigint("total_bytes", { mode: "number" }).default(0).notNull(),
    note: text("note").default("").notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [uniqueIndex("landing_site_releases_site_number_unique").on(table.siteId, table.number), index("landing_site_releases_created_by_index").on(table.createdBy)],
);
