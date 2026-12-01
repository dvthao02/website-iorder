"use client";

import { useMemo, useState } from "react";

import type { VisitorVisitItem } from "@iorder/shared/server/visits/visits.contract";
import { summarizeUserAgent } from "@iorder/shared/server/shared/user-agent";

import { countryLabel, referrerLabel, visitTime } from "@/lib/analytics-labels";

import { AdminDataTable, type AdminDataTableColumn } from "./ui/admin-data-table";
import { AdminSearchField } from "./ui/admin-search-field";

const number = new Intl.NumberFormat("vi-VN");

// Độ rộng đủ chứa tên cột kèm biểu tượng sắp xếp và ghim.
const columns: AdminDataTableColumn<VisitorVisitItem>[] = [
  { id: "ip", label: "Địa chỉ IP", defaultWidth: 150, cell: (visit) => <code>{visit.ipAddress}</code>, sortValue: (visit) => visit.ipAddress },
  { id: "time", label: "Lần cuối", defaultWidth: 140, cell: (visit) => visitTime(visit.lastSeenAt), sortValue: (visit) => visit.lastSeenAt.getTime(), sortFirst: "desc" },
  { id: "country", label: "Quốc gia", defaultWidth: 120, cell: (visit) => visit.country ? countryLabel(visit.country) : "—", sortValue: (visit) => visit.country },
  { id: "device", label: "Thiết bị", defaultWidth: 220, cell: (visit) => <span title={visit.userAgent ?? undefined}>{summarizeUserAgent(visit.userAgent).label}</span>, sortValue: (visit) => summarizeUserAgent(visit.userAgent).label },
  { id: "entry", label: "Trang vào", defaultWidth: 180, cell: (visit) => visit.entryPath, sortValue: (visit) => visit.entryPath },
  { id: "last", label: "Trang cuối", defaultWidth: 180, cell: (visit) => visit.lastPath, sortValue: (visit) => visit.lastPath, defaultHidden: true },
  { id: "referrer", label: "Nguồn", defaultWidth: 140, cell: (visit) => visit.referrerHost ? referrerLabel(visit.referrerHost) : "Trực tiếp", sortValue: (visit) => visit.referrerHost },
  { id: "views", label: "Số trang xem", defaultWidth: 170, hint: "Số trang người này đã mở trong lần vào đó (các trang cách nhau dưới 30 phút gộp thành một lần vào)", cell: (visit) => number.format(visit.pageViews), sortValue: (visit) => visit.pageViews },
  { id: "started", label: "Bắt đầu", defaultWidth: 140, cell: (visit) => visitTime(visit.startedAt), sortValue: (visit) => visit.startedAt.getTime(), sortFirst: "desc", defaultHidden: true },
];

/** Chuỗi để tìm: IP, quốc gia (mã và tên), thiết bị, trang vào/cuối, nguồn; không phân biệt hoa thường. */
function searchText(visit: VisitorVisitItem) {
  return [visit.ipAddress, visit.country, visit.country ? countryLabel(visit.country) : "", summarizeUserAgent(visit.userAgent).label, visit.entryPath, visit.lastPath, visit.referrerHost].filter(Boolean).join(" ").toLowerCase();
}

/** Các lượt truy cập mới nhất kèm địa chỉ IP: ô tìm nhanh trên dữ liệu đã tải (200 lượt mới nhất), bảng cuộn trong khung 420px, cột đổi/ẩn/ghim được. */
export function VisitorIpsTable({ visits }: { visits: VisitorVisitItem[] }) {
  const [query, setQuery] = useState("");
  const needle = query.trim().toLowerCase();
  const rows = useMemo(() => needle ? visits.filter((visit) => searchText(visit).includes(needle)) : visits, [needle, visits]);
  return <>
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <AdminSearchField className="min-w-[min(100%,320px)]" label="Tìm theo IP, quốc gia, thiết bị hoặc trang" onChange={(event) => setQuery(event.target.value)} placeholder="Tìm theo IP, quốc gia, thiết bị, trang…" value={query} />
      {needle ? <span className="admin-text-muted text-xs">{number.format(rows.length)} / {number.format(visits.length)} lượt khớp</span> : null}
    </div>
    <AdminDataTable columns={columns} emptyMessage={needle ? "Không có lượt nào khớp từ khóa." : "Chưa có lượt truy cập nào được ghi IP."} getRowId={(visit) => visit.id} maxHeight={420} rows={rows} tableId="analytics-visitor-ips-v4" />
  </>;
}
