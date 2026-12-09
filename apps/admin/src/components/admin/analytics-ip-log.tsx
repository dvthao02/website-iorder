"use client";

import { Download } from "lucide-react";
import { useEffect, useState } from "react";

import { summarizeUserAgent } from "@iorder/shared/server/shared/user-agent";
import { visitSortKeys, type VisitLogPage, type VisitorVisitItem } from "@iorder/shared/server/visits/visits.contract";

import { requestAdmin } from "@/lib/admin-api";
import { formatDateTime, numberFormat } from "@/lib/analytics-format";
import { countryLabel, referrerLabel, visitTime } from "@/lib/analytics-labels";

import { useAnalyticsUrl } from "./use-analytics-url";
import { AdminButton } from "./ui/admin-button";
import { AdminDataTable, type AdminDataTableColumn, type AdminTableSort } from "./ui/admin-data-table";
import { AdminPagination } from "./ui/admin-pagination";
import { AdminSearchField } from "./ui/admin-search-field";
import { AdminSidePanel } from "./ui/admin-side-panel";

// Khóa sắp xếp gửi lên máy chủ (visitSortKeys); đổi tableId khi đổi cột mặc định.
const columns: AdminDataTableColumn<VisitorVisitItem>[] = [
  { id: "ip", label: "Địa chỉ IP", defaultWidth: 150, sortKey: "ip", cell: (visit) => <code>{visit.ipAddress}</code> },
  { id: "time", label: "Lần cuối", defaultWidth: 140, sortKey: "last", sortFirst: "desc", cell: (visit) => visitTime(visit.lastSeenAt) },
  { id: "country", label: "Quốc gia", defaultWidth: 120, sortKey: "country", cell: (visit) => visit.country ? countryLabel(visit.country) : "—" },
  { id: "device", label: "Thiết bị", defaultWidth: 220, cell: (visit) => <span title={visit.userAgent ?? undefined}>{summarizeUserAgent(visit.userAgent).label}</span> },
  { id: "entry", label: "Trang vào", defaultWidth: 180, cell: (visit) => visit.entryPath },
  { id: "last", label: "Trang cuối", defaultWidth: 180, cell: (visit) => visit.lastPath, defaultHidden: true },
  { id: "referrer", label: "Nguồn", defaultWidth: 140, cell: (visit) => visit.referrerHost ? referrerLabel(visit.referrerHost) : "Trực tiếp" },
  { id: "views", label: "Số trang xem", defaultWidth: 160, sortKey: "views", sortFirst: "desc", hint: "Số trang người này đã mở trong lần vào đó (các trang cách nhau dưới 30 phút gộp thành một lần vào)", cell: (visit) => numberFormat.format(visit.pageViews) },
  { id: "started", label: "Bắt đầu", defaultWidth: 140, sortKey: "started", sortFirst: "desc", cell: (visit) => visitTime(visit.startedAt), defaultHidden: true },
];

const isSortKey = (value: string | null): value is (typeof visitSortKeys)[number] => (visitSortKeys as readonly string[]).includes(value ?? "");

/**
 * Nhật ký IP (website tự ghi, không qua Umami; giữ theo số ngày ở `log.retentionDays`): tìm kiếm, lọc, sắp xếp, phân trang đều ở máy chủ và nằm trong URL.
 * Bấm một dòng xem lịch sử các lần vào của chính địa chỉ IP đó. Xuất CSV theo đúng bộ lọc đang chọn (tối đa 5.000 dòng) và có ghi nhật ký người xuất.
 */
export function AnalyticsIpLog({ log, search, from, to, country, sort }: { log: VisitLogPage; search: string; from: string; to: string; country: string | undefined; sort: AdminTableSort }) {
  const { push, pending, params } = useAnalyticsUrl();
  const [query, setQuery] = useState(search);
  const [selected, setSelected] = useState<string | null>(null);
  const totalPages = Math.max(1, Math.ceil(log.total / log.pageSize));
  const csvParams = new URLSearchParams({ format: "csv", from, to });
  if (search) csvParams.set("q", search);
  if (country) csvParams.set("country", country);
  const urlSort = params.get("sort");
  if (isSortKey(urlSort)) { csvParams.set("sort", urlSort); csvParams.set("dir", params.get("dir") === "asc" ? "asc" : "desc"); }

  return <div aria-busy={pending}>
    <div className="admin-analytics-toolbar">
      <form className="admin-analytics-toolbar__actions" onSubmit={(event) => { event.preventDefault(); push((next) => { if (query.trim()) next.set("q", query.trim()); else next.delete("q"); next.delete("page"); }); }}>
        <AdminSearchField label="Tìm theo IP, quốc gia, thiết bị hoặc trang" onChange={(event) => setQuery(event.target.value)} placeholder="Tìm theo IP, quốc gia, thiết bị, trang…" value={query} />
      </form>
      <div className="admin-analytics-toolbar__actions">
        <span className="admin-analytics-caption">{numberFormat.format(log.uniqueIps)} IP khác nhau · {numberFormat.format(log.total)} lượt</span>
        <AdminButton disabled={!log.total} leadingIcon={<Download aria-hidden="true" size={14} />} onClick={() => { const link = document.createElement("a"); link.href = `/api/v1/admin/visitor-ips?${csvParams}`; link.download = ""; document.body.append(link); link.click(); link.remove(); }} size="sm" type="button" variant="secondary">Xuất CSV</AdminButton>
      </div>
    </div>
    <AdminDataTable
      columns={columns}
      emptyMessage={search || country ? "Không có lượt nào khớp bộ lọc." : "Chưa có lượt truy cập nào được ghi IP trong khoảng này."}
      getRowId={(visit) => visit.id}
      maxHeight={480}
      onRowClick={(visit) => setSelected(visit.ipAddress)}
      onSortChange={(next) => push((nextParams) => { if (next) { nextParams.set("sort", next.key); nextParams.set("dir", next.dir); } else { nextParams.delete("sort"); nextParams.delete("dir"); } nextParams.delete("page"); })}
      rows={log.rows}
      sort={sort}
      tableId="analytics-ip-log-v1"
    />
    <AdminPagination disabled={pending} label="Phân trang nhật ký IP" onChange={(page) => push((next) => next.set("page", String(page)))} onPageSizeChange={(size) => push((next) => { next.set("pageSize", String(size)); next.delete("page"); })} page={log.page} pageSize={log.pageSize} total={log.total} totalPages={totalPages} unit="lượt" />
    <AdminSidePanel className="admin-side-panel--w50" closeLabel="Đóng lịch sử IP" isOpen={selected !== null} label="Lịch sử địa chỉ IP" onClose={() => setSelected(null)}>
      {selected ? <IpHistory ip={selected} key={selected} /> : null}
    </AdminSidePanel>
  </div>;
}

/** Lịch sử các lần vào của một địa chỉ IP trong thời gian còn lưu (tải khi mở). Một IP có thể là nhiều người (mạng công ty, nhà mạng dùng chung). */
function IpHistory({ ip }: { ip: string }) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ attempt: number; visits?: VisitorVisitItem[]; error?: string }>({ attempt: -1 });
  useEffect(() => {
    const controller = new AbortController();
    requestAdmin(`/api/v1/admin/visitor-ips?q=${encodeURIComponent(ip)}&pageSize=100&sort=started&dir=desc`, { signal: controller.signal }, "Không tải được lịch sử của IP này.")
      .then((payload) => {
        const rows = (payload as { log?: VisitLogPage } | null)?.log?.rows ?? [];
        setState({ attempt, visits: rows.filter((visit) => visit.ipAddress === ip) });
      })
      .catch((error: unknown) => { if (!controller.signal.aborted) setState({ attempt, error: error instanceof Error ? error.message : "Không tải được lịch sử của IP này." }); });
    return () => controller.abort();
  }, [ip, attempt]);

  const loading = state.attempt !== attempt;
  const visits = state.visits ?? [];
  const pages = visits.reduce((sum, visit) => sum + visit.pageViews, 0);
  const countries = [...new Set(visits.map((visit) => visit.country).filter((value): value is string => Boolean(value)))];
  return <>
    <header className="admin-list-manager__panel-header">
      <p>Lịch sử địa chỉ IP</p>
      <h2><code>{ip}</code></h2>
    </header>
    <div className="admin-list-manager__form">
      {loading ? <p aria-live="polite" className="admin-dashboard__empty">Đang tải lịch sử…</p>
        : state.error ? <p className="admin-dashboard__empty" role="alert">{state.error} <button className="admin-link" onClick={() => setAttempt((value) => value + 1)} type="button">Thử lại</button></p>
        : !visits.length ? <p className="admin-dashboard__empty">Không còn lượt nào của IP này (IP tự xóa sau thời gian lưu).</p>
        : <>
          <dl className="admin-analytics-facts">
            <div><dt>Số lần vào</dt><dd>{numberFormat.format(visits.length)}{visits.length >= 100 ? "+" : ""}</dd></div>
            <div><dt>Tổng trang xem</dt><dd>{numberFormat.format(pages)}</dd></div>
            <div><dt>Lần đầu</dt><dd>{formatDateTime(visits[visits.length - 1].startedAt)}</dd></div>
            <div><dt>Lần cuối</dt><dd>{formatDateTime(visits[0].lastSeenAt)}</dd></div>
            <div><dt>Quốc gia</dt><dd>{countries.length ? countries.map(countryLabel).join(", ") : "—"}</dd></div>
            <div><dt>Thiết bị gần nhất</dt><dd>{summarizeUserAgent(visits[0].userAgent).label}</dd></div>
          </dl>
          <h3 className="admin-analytics-subtitle">Các lần vào</h3>
          <ol className="admin-journey">{visits.map((visit) => <li className="admin-journey__step" key={visit.id}>
            <time dateTime={new Date(visit.startedAt).toISOString()}>{visitTime(visit.startedAt)}</time>
            <div>
              <strong>{visit.entryPath}</strong>
              <span className="admin-analytics-caption">{visit.pageViews > 1 ? `${numberFormat.format(visit.pageViews)} trang, kết thúc ở ${visit.lastPath}` : "1 trang"} · {visit.referrerHost ? `từ ${referrerLabel(visit.referrerHost)}` : "truy cập trực tiếp"}</span>
            </div>
          </li>)}</ol>
        </>}
      <p className="admin-analytics-caption">Một địa chỉ IP có thể gồm nhiều người dùng chung mạng (công ty, quán cà phê, nhà mạng); IP không xác định danh tính một người.</p>
    </div>
  </>;
}
