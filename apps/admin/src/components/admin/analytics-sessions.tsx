"use client";

import { useEffect, useState } from "react";

import type { AnalyticsVisitor } from "@iorder/shared/server/analytics/analytics.contract";
import type { AnalyticsSessionDetail, AnalyticsSessionsPage } from "@iorder/shared/server/analytics/analytics-report";

import { requestAdmin } from "@/lib/admin-api";
import { formatDateTime, numberFormat } from "@/lib/analytics-format";
import { browserLabel, deviceLabel, referrerLabel, visitorPlace, visitTime } from "@/lib/analytics-labels";
import { analyticsPageLabel } from "@/lib/analytics-page-label";

import { useAnalyticsUrl } from "./use-analytics-url";
import { AdminDataTable, type AdminDataTableColumn } from "./ui/admin-data-table";
import { AdminPagination } from "./ui/admin-pagination";
import { AdminSearchField } from "./ui/admin-search-field";
import { AdminSidePanel } from "./ui/admin-side-panel";

// Đổi tableId khi đổi cột mặc định: CMS nhớ độ rộng/cột ẩn theo tableId ở trình duyệt.
const columns: AdminDataTableColumn<AnalyticsVisitor>[] = [
  { id: "time", label: "Lần cuối", defaultWidth: 140, cell: (visitor) => visitTime(visitor.lastSeen) },
  { id: "place", label: "Vị trí", defaultWidth: 170, cell: (visitor) => visitorPlace(visitor) },
  { id: "device", label: "Thiết bị", defaultWidth: 120, cell: (visitor) => deviceLabel(visitor.device) },
  { id: "browser", label: "Trình duyệt", defaultWidth: 170, cell: (visitor) => visitor.browser ? browserLabel(visitor.browser) : "—" },
  { id: "os", label: "Hệ điều hành", defaultWidth: 140, cell: (visitor) => visitor.os ?? "—" },
  { id: "screen", label: "Màn hình", defaultWidth: 120, cell: (visitor) => visitor.screen ?? "—", defaultHidden: true },
  { id: "language", label: "Ngôn ngữ", defaultWidth: 110, cell: (visitor) => visitor.language ?? "—", defaultHidden: true },
  { id: "visits", label: "Số lần vào", defaultWidth: 130, hint: "Số lần người này mở website (hai lần cách nhau trên 30 phút tính là hai lần vào)", cell: (visitor) => numberFormat.format(visitor.visits) },
  { id: "views", label: "Số trang xem", defaultWidth: 160, hint: "Tổng số trang người này đã mở trong tất cả các lần vào", cell: (visitor) => numberFormat.format(visitor.views) },
];

/**
 * Danh sách phiên (người truy cập) theo Umami, phân trang và tìm kiếm ở máy chủ (mới nhất trước; Umami không cho sắp theo cột khác).
 * Bấm một dòng mở hành trình của phiên đó: từng trang đã xem theo thời gian, nguồn vào và sự kiện đã ghi.
 */
export function AnalyticsSessions({ sessions, search }: { sessions: AnalyticsSessionsPage; search: string }) {
  const { push, pending } = useAnalyticsUrl();
  const [query, setQuery] = useState(search);
  const [selected, setSelected] = useState<AnalyticsVisitor | null>(null);
  const totalPages = Math.max(1, Math.ceil(sessions.total / sessions.pageSize));
  return <div aria-busy={pending}>
    <div className="admin-analytics-toolbar">
      <form className="admin-analytics-toolbar__actions" onSubmit={(event) => { event.preventDefault(); push((params) => { if (query.trim()) params.set("q", query.trim()); else params.delete("q"); params.delete("page"); }); }}>
        <AdminSearchField label="Tìm phiên theo trình duyệt, hệ điều hành, thành phố, quốc gia…" onChange={(event) => setQuery(event.target.value)} placeholder="Tìm theo trình duyệt, thành phố…" value={query} />
      </form>
      <span className="admin-analytics-caption">{numberFormat.format(sessions.total)} phiên{search ? " khớp từ khóa" : ""}</span>
    </div>
    <AdminDataTable columns={columns} emptyMessage={search ? "Không có phiên nào khớp từ khóa." : "Chưa có phiên truy cập nào trong khoảng này."} getRowId={(visitor) => `${visitor.id}|${visitor.firstSeen ?? ""}`} maxHeight={480} onRowClick={setSelected} rows={sessions.rows} tableId="analytics-sessions-v1" />
    <AdminPagination disabled={pending} label="Phân trang phiên truy cập" onChange={(page) => push((params) => params.set("page", String(page)))} onPageSizeChange={(size) => push((params) => { params.set("pageSize", String(size)); params.delete("page"); })} page={sessions.page} pageSize={sessions.pageSize} total={sessions.total} totalPages={totalPages} unit="phiên" />
    <AdminSidePanel className="admin-side-panel--w50" closeLabel="Đóng hành trình" isOpen={selected !== null} label="Hành trình khách truy cập" onClose={() => setSelected(null)}>
      {selected ? <SessionJourney key={`${selected.id}|${selected.firstSeen ?? ""}`} visitor={selected} /> : null}
    </AdminSidePanel>
  </div>;
}

/** Hành trình một phiên: tải khi mở (không tải trước cho cả bảng). Lỗi hiện ngay trong khung và có nút thử lại; không đoán hành trình khi Umami không trả được. */
function SessionJourney({ visitor }: { visitor: AnalyticsVisitor }) {
  const [state, setState] = useState<{ attempt: number; done: boolean; detail?: AnalyticsSessionDetail; error?: string }>({ attempt: 0, done: false });
  const [attempt, setAttempt] = useState(0);
  const loading = !state.done || state.attempt !== attempt;

  useEffect(() => {
    const controller = new AbortController();
    requestAdmin(`/api/v1/admin/analytics/session?id=${encodeURIComponent(visitor.id)}`, { signal: controller.signal }, "Không tải được hành trình của phiên này.")
      .then((payload) => setState({ attempt, done: true, detail: (payload as { session?: AnalyticsSessionDetail } | null)?.session }))
      .catch((error: unknown) => { if (!controller.signal.aborted) setState({ attempt, done: true, error: error instanceof Error ? error.message : "Không tải được hành trình của phiên này." }); });
    return () => controller.abort();
  }, [visitor.id, attempt]);

  const steps = state.detail?.steps ?? [];
  const titles = state.detail?.pageTitles;
  return <>
    <header className="admin-list-manager__panel-header">
      <p>Hành trình khách truy cập</p>
      <h2>{visitor.city || visitor.country ? visitorPlace(visitor) : "Vị trí không xác định"}</h2>
    </header>
    <div className="admin-list-manager__form">
      <dl className="admin-analytics-facts">
        <div><dt>Thiết bị</dt><dd>{deviceLabel(visitor.device)}</dd></div>
        <div><dt>Trình duyệt</dt><dd>{visitor.browser ? browserLabel(visitor.browser) : "—"}</dd></div>
        <div><dt>Hệ điều hành</dt><dd>{visitor.os ?? "—"}</dd></div>
        <div><dt>Màn hình</dt><dd>{visitor.screen ?? "—"}</dd></div>
        <div><dt>Ngôn ngữ</dt><dd>{visitor.language ?? "—"}</dd></div>
        <div><dt>Lần đầu / cuối</dt><dd>{formatDateTime(visitor.firstSeen)} – {formatDateTime(visitor.lastSeen)}</dd></div>
        <div><dt>Số lần vào</dt><dd>{numberFormat.format(visitor.visits)}</dd></div>
        <div><dt>Số trang xem</dt><dd>{numberFormat.format(visitor.views)}</dd></div>
      </dl>
      <h3 className="admin-analytics-subtitle">Các bước đã thực hiện</h3>
      {loading ? <p aria-live="polite" className="admin-dashboard__empty">Đang tải hành trình…</p>
        : state.error ? <p className="admin-dashboard__empty" role="alert">{state.error} <button className="admin-link" onClick={() => setAttempt((value) => value + 1)} type="button">Thử lại</button></p>
        : !steps.length ? <p className="admin-dashboard__empty">Phiên này chưa có bước nào được ghi lại.</p>
        : <ol className="admin-journey">{steps.map((step, index) => <li className="admin-journey__step" key={`${step.time}-${index}`}>
          <time dateTime={step.time}>{visitTime(step.time)}</time>
          <div>
            <strong>{step.event ? `Sự kiện: ${step.event}` : analyticsPageLabel(step.path, titles)}</strong>
            <span className="admin-analytics-caption">{step.event ? step.path : step.path !== analyticsPageLabel(step.path, titles) ? step.path : ""}{step.query ? ` ?${step.query}` : ""}</span>
            {step.referrer && index === 0 ? <span className="admin-analytics-caption">Đến từ {referrerLabel(step.referrer)}</span> : null}
          </div>
        </li>)}</ol>}
    </div>
  </>;
}
