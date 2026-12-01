"use client";

import type { AnalyticsVisitor } from "@iorder/shared/server/analytics/analytics.service";

import { browserLabel, deviceLabel, visitorPlace, visitTime } from "@/lib/analytics-labels";

import { AdminDataTable, type AdminDataTableColumn } from "./ui/admin-data-table";

const number = new Intl.NumberFormat("vi-VN");

// Đổi tableId khi đổi độ rộng mặc định: CMS nhớ độ rộng cột đã lưu ở trình duyệt theo tableId nên độ rộng mới không áp cho người đã mở bảng (-v4: đổi tên cột số và căn trái).
// Độ rộng đủ chứa tên cột kèm biểu tượng sắp xếp và ghim (tên cột không bị cắt thành "Truy cập lầ…").
const columns: AdminDataTableColumn<AnalyticsVisitor>[] = [
  { id: "time", label: "Lần cuối", defaultWidth: 140, cell: (visitor) => visitTime(visitor.lastSeen), sortValue: (visitor) => visitor.lastSeen ? Date.parse(visitor.lastSeen) : null, sortFirst: "desc" },
  { id: "place", label: "Vị trí", defaultWidth: 170, cell: (visitor) => visitorPlace(visitor), sortValue: (visitor) => visitorPlace(visitor) },
  { id: "device", label: "Thiết bị", defaultWidth: 120, cell: (visitor) => deviceLabel(visitor.device), sortValue: (visitor) => deviceLabel(visitor.device) },
  { id: "browser", label: "Trình duyệt", defaultWidth: 180, cell: (visitor) => visitor.browser ? browserLabel(visitor.browser) : "—", sortValue: (visitor) => visitor.browser ? browserLabel(visitor.browser) : null },
  { id: "os", label: "Hệ điều hành", defaultWidth: 140, cell: (visitor) => visitor.os ?? "—", sortValue: (visitor) => visitor.os },
  { id: "screen", label: "Màn hình", defaultWidth: 130, cell: (visitor) => visitor.screen ?? "—", defaultHidden: true },
  { id: "language", label: "Ngôn ngữ", defaultWidth: 120, cell: (visitor) => visitor.language ?? "—", defaultHidden: true },
  { id: "visits", label: "Số lần vào", defaultWidth: 130, hint: "Số lần người này mở website (hai lần cách nhau trên 30 phút tính là hai lần vào)", cell: (visitor) => number.format(visitor.visits), sortValue: (visitor) => visitor.visits },
  { id: "views", label: "Số trang xem", defaultWidth: 170, hint: "Tổng số trang người này đã mở trong tất cả các lần vào", cell: (visitor) => number.format(visitor.views), sortValue: (visitor) => visitor.views },
];

/** Người truy cập gần đây (mỗi dòng một phiên): vị trí, thiết bị, trình duyệt. Bảng dùng chung của CMS nên cột đổi/ẩn/ghim được; quá 420px thì cuộn trong khung. */
export function AnalyticsVisitorsTable({ visitors }: { visitors: AnalyticsVisitor[] }) {
  return <AdminDataTable columns={columns} emptyMessage="Chưa có người truy cập nào trong khoảng này." getRowId={(visitor) => visitor.id} maxHeight={420} rows={visitors} tableId="analytics-visitors-v4" />;
}
