"use client";

import type { VisitorVisitItem } from "@iorder/shared/server/visits/visits.contract";
import { summarizeUserAgent } from "@iorder/shared/server/shared/user-agent";

import { countryLabel, referrerLabel, visitTime } from "@/lib/analytics-labels";

import { AdminDataTable, type AdminDataTableColumn } from "./ui/admin-data-table";

const number = new Intl.NumberFormat("vi-VN");

const columns: AdminDataTableColumn<VisitorVisitItem>[] = [
  { id: "ip", label: "Địa chỉ IP", defaultWidth: 170, cell: (visit) => <code>{visit.ipAddress}</code>, sortValue: (visit) => visit.ipAddress },
  { id: "time", label: "Truy cập lần cuối", defaultWidth: 150, cell: (visit) => visitTime(visit.lastSeenAt), sortValue: (visit) => visit.lastSeenAt.getTime(), sortFirst: "desc" },
  { id: "country", label: "Quốc gia", defaultWidth: 130, cell: (visit) => visit.country ? countryLabel(visit.country) : "—", sortValue: (visit) => visit.country },
  { id: "device", label: "Thiết bị", defaultWidth: 260, cell: (visit) => <span title={visit.userAgent ?? undefined}>{summarizeUserAgent(visit.userAgent).label}</span>, sortValue: (visit) => summarizeUserAgent(visit.userAgent).label },
  { id: "entry", label: "Trang vào", defaultWidth: 220, cell: (visit) => visit.entryPath, sortValue: (visit) => visit.entryPath },
  { id: "last", label: "Trang cuối", defaultWidth: 220, cell: (visit) => visit.lastPath, sortValue: (visit) => visit.lastPath, defaultHidden: true },
  { id: "referrer", label: "Nguồn", defaultWidth: 160, cell: (visit) => visit.referrerHost ? referrerLabel(visit.referrerHost) : "Trực tiếp", sortValue: (visit) => visit.referrerHost },
  { id: "views", label: "Trang đã xem", defaultWidth: 120, align: "right", cell: (visit) => number.format(visit.pageViews), sortValue: (visit) => visit.pageViews },
  { id: "started", label: "Bắt đầu", defaultWidth: 150, cell: (visit) => visitTime(visit.startedAt), sortValue: (visit) => visit.startedAt.getTime(), sortFirst: "desc", defaultHidden: true },
];

/** Các lượt truy cập mới nhất kèm địa chỉ IP (bảng dùng chung của CMS, cột đổi/ẩn/ghim được). */
export function VisitorIpsTable({ visits }: { visits: VisitorVisitItem[] }) {
  return <AdminDataTable columns={columns} emptyMessage="Chưa có lượt truy cập nào được ghi IP." getRowId={(visit) => visit.id} rows={visits} tableId="analytics-visitor-ips" />;
}
