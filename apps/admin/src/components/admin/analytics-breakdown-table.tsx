"use client";

import { Download } from "lucide-react";
import { useMemo, useState } from "react";

import { breakdownLabel, type BreakdownKind } from "@/lib/analytics-labels";
import type { AnalyticsPageTitles } from "@/lib/analytics-page-label";
import { downloadCsv, numberFormat, shareFormat } from "@/lib/analytics-format";

import { AdminButton } from "./ui/admin-button";
import { AdminDataTable, type AdminDataTableColumn, type AdminTableSort } from "./ui/admin-data-table";
import { AdminFilterTabs } from "./ui/admin-filter-tabs";
import { AdminPagination } from "./ui/admin-pagination";
import { AdminSearchField } from "./ui/admin-search-field";
import { useClientPagination } from "./ui/use-client-pagination";

export type BreakdownDataset = {
  key: string;
  label: string;
  /** Tên cột đầu ("Trang", "Nguồn"…). */
  column: string;
  kind: BreakdownKind;
  items: Array<{ value: string; visitors: number }>;
  /** Lời nói rõ khi nhóm trống (khác "bằng 0" hay "lỗi"): ví dụ UTM chỉ có khi đường dẫn quảng cáo gắn tham số. */
  empty: string;
  /** Umami không trả được nhóm này: hiện là "chưa có số liệu", không phải 0. */
  unavailable?: boolean;
  /** Nhóm trang: tên nội dung theo đường dẫn (Backend gửi kèm báo cáo). */
  titles?: AnalyticsPageTitles;
};

type Row = { value: string; label: string; visitors: number; share: number };

/**
 * Bảng xếp hạng nhiều nhóm số liệu (tab con) có tìm kiếm, sắp xếp, phân trang và xuất CSV. Dữ liệu Umami đã nạp đủ nên mọi thao tác chạy trong trình duyệt;
 * "Tỉ lệ" là phần trăm trên tổng của nhóm đang xem. Người truy cập của từng dòng không cộng được thành tổng người truy cập (một người có thể ở nhiều dòng).
 */
export function AnalyticsBreakdownTable({ datasets, filename, title }: { datasets: BreakdownDataset[]; filename: string; title: string }) {
  const [active, setActive] = useState(datasets[0].key);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<AdminTableSort>({ key: "visitors", dir: "desc" });
  const dataset = datasets.find((item) => item.key === active) ?? datasets[0];
  const needle = search.trim().toLowerCase();

  const rows = useMemo(() => {
    const total = dataset.items.reduce((sum, item) => sum + item.visitors, 0);
    const all: Row[] = dataset.items.map((item) => ({ value: item.value, label: breakdownLabel(dataset.kind, item.value, dataset.titles), visitors: item.visitors, share: total ? item.visitors / total : 0 }));
    const filtered = needle ? all.filter((row) => `${row.label} ${row.value}`.toLowerCase().includes(needle)) : all;
    const direction = sort?.dir === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => sort?.key === "label" ? direction * a.label.localeCompare(b.label, "vi") : direction * (a.visitors - b.visitors) || a.label.localeCompare(b.label, "vi"));
  }, [dataset, needle, sort]);

  const { rows: pageRows, pagination } = useClientPagination(rows, `${dataset.key}|${needle}|${sort?.key}|${sort?.dir}`, 10);

  const columns: AdminDataTableColumn<Row>[] = [
    { id: "label", label: dataset.column, defaultWidth: 320, sortKey: "label", cell: (row) => <span title={row.label !== row.value && row.value ? row.value : undefined}>{row.label}</span> },
    { id: "visitors", label: "Người truy cập", defaultWidth: 160, sortKey: "visitors", sortFirst: "desc", cell: (row) => numberFormat.format(row.visitors) },
    { id: "share", label: "Tỉ lệ", defaultWidth: 110, cell: (row) => shareFormat.format(row.share) },
  ];

  const exportCsv = () => downloadCsv(`${filename}-${dataset.key}.csv`, [dataset.column, "Giá trị gốc", "Người truy cập", "Tỉ lệ"], rows.map((row) => [row.label, row.value, row.visitors, `${(row.share * 100).toFixed(1)}%`]));

  return <>
    <div className="admin-analytics-toolbar">
      {datasets.length > 1 ? <AdminFilterTabs ariaLabel={title} items={datasets.map((item) => ({ label: item.label, value: item.key }))} onValueChange={(key) => { setActive(key); setSearch(""); }} value={dataset.key} /> : null}
      <div className="admin-analytics-toolbar__actions">
        <AdminSearchField label={`Tìm trong ${dataset.label}`} onChange={(event) => setSearch(event.target.value)} placeholder="Tìm kiếm…" value={search} />
        <AdminButton disabled={!rows.length} leadingIcon={<Download aria-hidden="true" size={14} />} onClick={exportCsv} size="sm" type="button" variant="secondary">Xuất CSV</AdminButton>
      </div>
    </div>
    {dataset.unavailable ? <p className="admin-dashboard__empty">Công cụ thống kê chưa trả được số liệu này. Thử tải lại sau ít phút.</p> : null}
    {!dataset.unavailable ? <>
      <AdminDataTable columns={columns} emptyMessage={needle ? "Không có dòng nào khớp từ khóa." : dataset.empty} getRowId={(row) => row.value || "(trống)"} onSortChange={setSort} rows={pageRows} showSettingsButton={false} sort={sort} tableId={`analytics-breakdown-${dataset.key}-v1`} />
      {rows.length > pagination.pageSize ? <AdminPagination {...pagination} label={`Phân trang ${dataset.label}`} unit="dòng" /> : null}
    </> : null}
  </>;
}
