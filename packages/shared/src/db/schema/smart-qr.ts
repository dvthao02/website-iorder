import { boolean, integer, jsonb, pgTable, primaryKey, timestamp, uniqueIndex, uuid, varchar } from "drizzle-orm/pg-core";

import { users } from "./identity";
import { mediaAssets } from "./media";
import { timestamps } from "./shared";

// Smart QR: mã in ra mang địa chỉ cố định /qr/<slug>; đích theo hệ điều hành nằm ở đây nên đổi được mà không in lại mã.
export const smartQrCodes = pgTable(
  "smart_qr_codes",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: varchar("name", { length: 120 }).notNull(),
    /** Không đổi sau khi tạo: mã đã in mang giá trị này. */
    slug: varchar("slug", { length: 60 }).notNull(),
    androidUrl: varchar("android_url", { length: 2000 }),
    iosUrl: varchar("ios_url", { length: 2000 }),
    /** Đích cho máy tính, thiết bị lạ và hệ điều hành chưa có link riêng. */
    defaultUrl: varchar("default_url", { length: 2000 }).notNull(),
    isEnabled: boolean("is_enabled").default(true).notNull(),
    logoMediaId: uuid("logo_media_id").references(() => mediaAssets.id, { onDelete: "set null" }),
    /** Cỡ ảnh, khoảng trắng, màu; đọc qua smartQrStyleSchema. */
    style: jsonb("style").notNull(),
    createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
    version: integer("version").default(0).notNull(), ...timestamps(),
  },
  (table) => [uniqueIndex("smart_qr_codes_slug_unique").on(table.slug)],
);

// Lượt quét chỉ là số đếm theo giờ, hệ điều hành và loại thiết bị; không có IP hay thông tin nhận ra người quét.
export const smartQrScans = pgTable(
  "smart_qr_scans",
  {
    qrId: uuid("qr_id").notNull().references(() => smartQrCodes.id, { onDelete: "cascade" }),
    hour: timestamp("hour", { withTimezone: true }).notNull(),
    system: varchar("system", { length: 16 }).notNull(),
    device: varchar("device", { length: 16 }).notNull(),
    scans: integer("scans").default(0).notNull(),
  },
  (table) => [primaryKey({ columns: [table.qrId, table.hour, table.system, table.device] })],
);
