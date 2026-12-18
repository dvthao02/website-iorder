"use client";

import { ExternalLink, ListChecks, Play, RefreshCw, SearchCheck } from "lucide-react";
import React, { useMemo, useState } from "react";

import {
  searchConsoleIndexStatuses, type SearchConsoleIndexReport, type SearchConsoleIndexStatus,
} from "@iorder/shared/server/search-console/search-console.contract";

import { AdminButton } from "./ui/admin-button";
import { AdminDataTable, type AdminDataTableColumn } from "./ui/admin-data-table";
import { AdminFilterBar, type AdminFilterChip } from "./ui/admin-filter-bar";
import { AdminStatusBadge } from "./ui/admin-feedback";
import { AdminPagination } from "./ui/admin-pagination";
import { AdminSearchField } from "./ui/admin-search-field";
import { useClientPagination } from "./ui/use-client-pagination";

// Bảng "Quản lý URL": mọi trang trong sơ đồ trang với tình trạng trên Google, lọc theo tình trạng/danh mục, tìm theo đường dẫn,
// kiểm tra lại từng trang hoặc nhiều trang đã chọn (tối đa 20 mỗi lượt gửi). Trang chưa có câu trả lời của Google hiện "Chưa kiểm tra".

type Tone = "success" | "warning" | "info" | "neutral" | "error";
// Cùng tên và màu với thanh tình trạng, bảng lý do ở phần Lập chỉ mục trang (search-console-report.tsx dùng lại bảng này).
export const urlStatusMeta: Record<SearchConsoleIndexStatus, { label: string; tone: Tone }> = {
  indexed: { label: "Đã có trên Google", tone: "success" },
  crawled_not_indexed: { label: "Google đã đọc, chưa đưa lên", tone: "warning" },
  discovered_not_indexed: { label: "Google biết, chưa đọc", tone: "info" },
  unknown: { label: "Google chưa biết", tone: "neutral" },
  excluded: { label: "Google không đưa lên", tone: "warning" },
  error: { label: "Google đọc bị lỗi", tone: "error" },
};

/** Danh mục suy ra từ phần đầu đường dẫn (URL công khai là tiếng Anh, trùng tên thư mục route của website). */
const categoryBySegment: Record<string, string> = {
  news: "Tin tức", support: "Hỗ trợ", "online-support": "Hỗ trợ", equipment: "Thiết bị", software: "Phần mềm", solutions: "Giải pháp",
  about: "Giới thiệu", contact: "Liên hệ", author: "Tác giả", pages: "Trang tự tạo", ev: "iOrder EV",
  "privacy-policy": "Chính sách", "terms-of-use": "Chính sách", "payment-policy": "Chính sách", "complaint-policy": "Chính sách",
  "delivery-return-policy": "Chính sách", "pricing-policy": "Chính sách", "supply-conditions": "Chính sách",
};
export function urlCategory(path: string) {
  if (!path.startsWith("/")) return "Trang khác";
  const segment = path.split("/")[1] ?? "";
  return segment ? categoryBySegment[segment] ?? "Trang khác" : "Trang chủ";
}

type UrlRow = { url: string; path: string; category: string; status: SearchConsoleIndexStatus | null; coverage: string | null; checkedAt: string | null; lastCrawlAt: string | null; googleCanonical: string | null };
type StatusFilter = "all" | SearchConsoleIndexStatus | "unchecked";

const dateTime = new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Ho_Chi_Minh" });
const parts = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Ho_Chi_Minh" });
/** "17/12/2026 10:30" (giờ Việt Nam). */
export function shortDateTime(value: string) {
  const part = Object.fromEntries(parts.formatToParts(new Date(value)).map((item) => [item.type, item.value]));
  return `${part.day}/${part.month}/${part.year} ${part.hour}:${part.minute}`;
}
const statusOrder = (status: SearchConsoleIndexStatus | null) => status ? searchConsoleIndexStatuses.indexOf(status) : searchConsoleIndexStatuses.length;
const pathOf = (url: string) => { try { const parsed = new URL(url); return parsed.pathname + parsed.search || "/"; } catch { return url; } };

export function urlRows(index: SearchConsoleIndexReport): UrlRow[] {
  const answered = index.items.map((item): UrlRow => ({ url: item.url, path: item.path, category: urlCategory(item.path), status: item.status, coverage: item.coverage, checkedAt: item.checkedAt ?? index.checkedAt, lastCrawlAt: item.lastCrawlAt, googleCanonical: item.googleCanonical }));
  const seen = new Set(answered.map((row) => row.url));
  const pending = index.unchecked.filter((url) => !seen.has(url)).map((url): UrlRow => { const path = pathOf(url); return { url, path, category: urlCategory(path), status: null, coverage: null, checkedAt: null, lastCrawlAt: null, googleCanonical: null }; });
  return [...answered, ...pending];
}

/** Liên kết mở đúng trang này trong công cụ Kiểm tra URL của Search Console. */
function inspectLink(property: string, url: string) {
  return `https://search.google.com/search-console/inspect?resource_id=${encodeURIComponent(property)}&id=${encodeURIComponent(url)}`;
}

export function SearchConsoleUrlTable({ index, canCheck, checking, inspecting = [], tooSoonUntil, onCheckAll, onInspect }: {
  index: SearchConsoleIndexReport;
  canCheck: boolean;
  /** Đang hỏi cả sơ đồ trang. */
  checking: boolean;
  /** Địa chỉ đang được hỏi riêng. */
  inspecting?: readonly string[];
  /** Kiểm tra tất cả bị giới hạn tới lúc này (Google giới hạn lượt hỏi). */
  tooSoonUntil?: string | null;
  onCheckAll?: () => void;
  onInspect?: (urls: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [category, setCategory] = useState("all");
  const [selected, setSelected] = useState<string[]>([]);
  const rows = useMemo(() => urlRows(index), [index]);
  const busy = checking || inspecting.length > 0;
  const categories = useMemo(() => [...new Set(rows.map((row) => row.category))].sort((a, b) => a.localeCompare(b, "vi")), [rows]);
  const counts = useMemo(() => rows.reduce((map, row) => map.set(row.status ?? "unchecked", (map.get(row.status ?? "unchecked") ?? 0) + 1), new Map<StatusFilter, number>()), [rows]);
  const needle = query.trim().toLocaleLowerCase("vi");
  const filtered = rows.filter((row) => (status === "all" || (row.status ?? "unchecked") === status) && (category === "all" || row.category === category) && (!needle || row.path.toLocaleLowerCase("vi").includes(needle)));
  const paged = useClientPagination(filtered, `${needle}|${status}|${category}`, 20);
  const statusLabel = (value: StatusFilter) => value === "unchecked" ? "Chưa kiểm tra" : value === "all" ? "Tất cả trạng thái" : urlStatusMeta[value].label;
  const chips: AdminFilterChip[] = [
    ...(status !== "all" ? [{ key: "status", label: statusLabel(status), onRemove: () => setStatus("all") }] : []),
    ...(category !== "all" ? [{ key: "category", label: category, onRemove: () => setCategory("all") }] : []),
  ];

  const columns: AdminDataTableColumn<UrlRow>[] = [
    { id: "url", label: "URL", defaultWidth: 340, minWidth: 200, sortValue: (row) => row.path, cell: (row) => <a className="admin-link admin-gsc-urls__url" href={row.url} rel="noreferrer" target="_blank" title={row.url}>{row.path}<ExternalLink aria-hidden="true" size={13} /></a> },
    { id: "category", label: "Danh mục", defaultWidth: 130, sortValue: (row) => row.category, cell: (row) => row.category },
    { id: "status", label: "Trạng thái trên Google", defaultWidth: 230, minWidth: 180, sortValue: (row) => statusOrder(row.status), cell: (row) => row.status
      ? <span className="admin-gsc-urls__status"><AdminStatusBadge tone={urlStatusMeta[row.status].tone}>{urlStatusMeta[row.status].label}</AdminStatusBadge>{row.status === "excluded" || row.status === "error" || row.googleCanonical ? <small>{row.googleCanonical ? `Google chọn bản chính: ${row.googleCanonical}` : row.coverage}</small> : null}</span>
      : <AdminStatusBadge tone="neutral">Chưa kiểm tra</AdminStatusBadge> },
    { id: "checked", label: "Kiểm tra gần nhất", defaultWidth: 160, sortValue: (row) => row.checkedAt ? Date.parse(row.checkedAt) : 0, sortFirst: "desc", hint: "Lúc CMS hỏi Google về trang này", cell: (row) => row.checkedAt ? <time dateTime={row.checkedAt} title={row.lastCrawlAt ? `Google đọc trang lần cuối ${dateTime.format(new Date(row.lastCrawlAt))}` : "Google chưa đọc trang này"}>{shortDateTime(row.checkedAt)}</time> : <span className="admin-text-muted">Chưa kiểm tra</span> },
    { id: "actions", label: "Thao tác", defaultWidth: 190, minWidth: 170, cell: (row) => <span className="admin-gsc-urls__actions">
      {canCheck ? <AdminButton disabled={busy} leadingIcon={row.checkedAt ? <RefreshCw aria-hidden="true" className={inspecting.includes(row.url) ? "admin-gsc-strip__spin" : undefined} /> : <Play aria-hidden="true" />} onClick={() => onInspect?.([row.url])} size="sm" variant="secondary">{inspecting.includes(row.url) ? "Đang kiểm tra…" : row.checkedAt ? "Kiểm tra lại" : "Kiểm tra"}</AdminButton> : null}
      <a aria-label={`Xem ${row.path} trong Search Console`} className="admin-button admin-button--secondary admin-button--sm admin-gsc-urls__inspect" href={inspectLink(index.property, row.url)} rel="noreferrer" target="_blank" title="Xem trong Search Console (công cụ Kiểm tra URL của Google, có nút yêu cầu lập chỉ mục)"><SearchCheck aria-hidden="true" size={16} /></a>
    </span> },
  ];

  const selectedCount = selected.length;
  const bulk = canCheck ? <AdminButton disabled={busy || (!selectedCount && Boolean(tooSoonUntil))} leadingIcon={<ListChecks aria-hidden="true" />} onClick={() => { if (selectedCount) { onInspect?.(selected); setSelected([]); } else onCheckAll?.(); }} size="sm" title={!selectedCount && tooSoonUntil ? `Google giới hạn số lần hỏi: kiểm tra tất cả được lại sau ${dateTime.format(new Date(tooSoonUntil))}. Chọn vài trang để kiểm tra riêng.` : selectedCount ? undefined : "Hỏi Google mọi trang trong sơ đồ trang (có thể mất 1–2 phút)"} variant="secondary">
    {checking ? "Đang hỏi Google…" : selectedCount ? `Kiểm tra ${selectedCount} trang đã chọn` : "Kiểm tra hàng loạt"}
  </AdminButton> : null;

  return <div className="admin-gsc-urls">
    <AdminFilterBar actions={bulk} chips={chips} onClearAll={() => { setQuery(""); setStatus("all"); setCategory("all"); }} onSubmit={(event) => event.preventDefault()} search={<AdminSearchField id="gsc-url-search" label="Tìm URL" onChange={(event) => setQuery(event.target.value)} placeholder="Tìm URL (vd: /news/, /support/…)" value={query} />}>
      <select aria-label="Lọc trạng thái trên Google" onChange={(event) => setStatus(event.target.value as StatusFilter)} value={status}>
        <option value="all">Tất cả trạng thái</option>
        {[...searchConsoleIndexStatuses, "unchecked" as const].filter((value) => counts.get(value)).map((value) => <option key={value} value={value}>{statusLabel(value)} ({counts.get(value)})</option>)}
      </select>
      <select aria-label="Lọc danh mục" onChange={(event) => setCategory(event.target.value)} value={category}>
        <option value="all">Tất cả danh mục</option>
        {categories.map((value) => <option key={value} value={value}>{value}</option>)}
      </select>
    </AdminFilterBar>
    {checking ? <p aria-busy="true" className="admin-status-note">Đang hỏi Google từng trang trong sơ đồ trang, có thể mất 1–2 phút. Rời màn vẫn chạy tiếp, kết quả lưu lại.</p> : null}
    <AdminDataTable columns={columns} emptyMessage={rows.length ? "Không có trang nào khớp bộ lọc." : "Sơ đồ trang chưa có trang nào."} getRowId={(row) => row.url} getRowLabel={(row) => row.path} isRowSelectable={() => canCheck} onSelectionChange={canCheck ? setSelected : undefined} rows={paged.rows} selectedIds={canCheck ? selected : undefined} tableId="cms-search-console-urls" />
    <AdminPagination label="Phân trang URL" unit="URL" {...paged.pagination} />
  </div>;
}
