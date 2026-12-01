"use client";

import type { AnalyticsVisitor } from "@iorder/shared/server/analytics/analytics.service";

import { deviceLabel, visitorPlace, visitTime } from "@/lib/analytics-labels";

import { AdminDataTable, type AdminDataTableColumn } from "./ui/admin-data-table";

const number = new Intl.NumberFormat("vi-VN");

const columns: AdminDataTableColumn<AnalyticsVisitor>[] = [
  { id: "time", label: "Truy cập lần cuối", defaultWidth: 150, cell: (visitor) => visitTime(visitor.lastSeen), sortValue: (visitor) => visitor.lastSeen ? Date.parse(visitor.lastSeen) : null, sortFirst: "desc" },
  { id: "place", label: "Vị trí", defaultWidth: 200, cell: (visitor) => visitorPlace(visitor), sortValue: (visitor) => visitorPlace(visitor) },
  { id: "device", label: "Thiết bị", defaultWidth: 130, cell: (visitor) => deviceLabel(visitor.device), sortValue: (visitor) => deviceLabel(visitor.device) },
  { id: "browser", label: "Trình duyệt", defaultWidth: 150, cell: (visitor) => visitor.browser ?? "—", sortValue: (visitor) => visitor.browser },
  { id: "os", label: "Hệ điều hành", defaultWidth: 150, cell: (visitor) => visitor.os ?? "—", sortValue: (visitor) => visitor.os },
  { id: "screen", label: "Màn hình", defaultWidth: 120, cell: (visitor) => visitor.screen ?? "—", defaultHidden: true },
  { id: "language", label: "Ngôn ngữ", defaultWidth: 110, cell: (visitor) => visitor.language ?? "—", defaultHidden: true },
  { id: "visits", label: "Số lượt", defaultWidth: 90, align: "right", cell: (visitor) => number.format(visitor.visits), sortValue: (visitor) => visitor.visits },
  { id: "views", label: "Trang đã xem", defaultWidth: 120, align: "right", cell: (visitor) => number.format(visitor.views), sortValue: (visitor) => visitor.views },
];

/** Người truy cập gần đây (mỗi dòng một phiên): vị trí, thiết bị, trình duyệt. Bảng dùng chung của CMS nên cột đổi/ẩn/ghim được. */
export function AnalyticsVisitorsTable({ visitors }: { visitors: AnalyticsVisitor[] }) {
  return <AdminDataTable columns={columns} emptyMessage="Chưa có người truy cập nào trong khoảng này." getRowId={(visitor) => visitor.id} rows={visitors} tableId="analytics-visitors" />;
}
