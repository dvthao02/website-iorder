"use client";

import { ArrowDownRight, ArrowUpRight, BarChart3, Check, ChevronDown, ChevronRight, ExternalLink, RefreshCw, Search, Trash2 } from "lucide-react";
import React, { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import {
  searchConsoleIndexCheckGapMinutes, searchConsoleIndexReportSchema, searchConsoleIndexStatuses, searchConsoleInspectBatchLimit, searchConsoleRangeDays,
  type SearchConsoleIndexItem, type SearchConsoleIndexReport, type SearchConsoleIndexStatus, type SearchConsoleRangeDays, type SearchConsoleReport, type SearchConsoleTotals,
} from "@iorder/shared/server/search-console/search-console.contract";

import { AdminApiError, requestAdminJson } from "../../lib/admin-api";
import { trendAxisLabel, trendFullLabel } from "../../lib/analytics-format";
import { SeriesPanels, type ChartPoint, type ChartSeries } from "./search-console-chart";
import { ConnectionPanelButton } from "./connection-panel";
import { rangeLabels, SearchConsoleConnectionStrip, SearchConsolePageHeader, SearchConsoleRangeMenu, type SearchConsoleConnectionInfo } from "./search-console-header";
import { SearchConsoleUrlTable, urlStatusMeta } from "./search-console-urls";
import { AdminButton } from "./ui/admin-button";
import { AdminCard } from "./ui/admin-card";
import { AdminNotice, AdminStatusBadge, useAdminToast } from "./ui/admin-feedback";
import { useAdminConfirm } from "./ui/admin-confirm-dialog";
import { AdminFilterTabs } from "./ui/admin-filter-tabs";
import { AdminHelpTip } from "./ui/admin-help-tip";
import { useOptionalAdminPermissions } from "./ui/admin-permissions";

// Màn Google Search Console sau khi đã nối, theo hai phần như chính Google: Hiệu suất (lượt nhấp, lượt hiển thị, tỉ lệ nhấp, vị trí theo ngày,
// đổi khoảng 7 ngày – 12 tháng, cụm khách gõ và trang được thấy) và Lập chỉ mục (trang nào đã có trên Google, lý do trang khác chưa có, diễn biến
// qua các lần kiểm tra), cuối cùng là sơ đồ trang. Tên chỉ số giữ đúng chữ Google dùng để so hai màn với nhau dễ.

type Connected = Extract<SearchConsoleReport, { connection: "connected" }>;
type MetricKey = keyof SearchConsoleTotals;

const number = new Intl.NumberFormat("vi-VN");
const decimal = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat("vi-VN", { style: "percent", maximumFractionDigits: 1 });
const dateTime = new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" });
const when = (value: string | null) => value ? dateTime.format(new Date(value)) : null;

export { rangeLabels };
const ranges = searchConsoleRangeDays;

const metricMeta: Record<MetricKey, { label: string; format: (value: number) => string; lowerIsBetter?: boolean }> = {
  clicks: { label: "Lượt nhấp", format: (value) => number.format(Math.round(value)) },
  impressions: { label: "Lượt hiển thị", format: (value) => number.format(Math.round(value)) },
  ctr: { label: "Tỉ lệ nhấp (CTR)", format: (value) => percent.format(value) },
  position: { label: "Vị trí trung bình", format: (value) => decimal.format(value), lowerIsBetter: true },
};
const metricOrder: MetricKey[] = ["clicks", "impressions", "ctr", "position"];

type Tone = "success" | "warning" | "info" | "neutral" | "error";
export const indexStatusMeta: Record<SearchConsoleIndexStatus, { label: string; tone: Tone; hint: string }> = {
  indexed: { ...urlStatusMeta.indexed, hint: "Trang đã nằm trong kết quả tìm kiếm của Google." },
  crawled_not_indexed: { ...urlStatusMeta.crawled_not_indexed, hint: "Google thấy trang chưa đủ giá trị riêng: thêm nội dung cụ thể, ảnh thật, câu hỏi khách hay hỏi và liên kết tới trang này từ trang khác." },
  discovered_not_indexed: { ...urlStatusMeta.discovered_not_indexed, hint: "Google đã thấy địa chỉ nhưng xếp lịch đọc sau, thường gặp ở website mới. Liên kết tới trang này từ trang chủ hoặc menu giúp nhanh hơn." },
  unknown: { ...urlStatusMeta.unknown, hint: "Sơ đồ trang đã gửi; Google thường tìm tới trong vài ngày đến vài tuần. Không cần làm gì thêm." },
  excluded: { ...urlStatusMeta.excluded, hint: "Trang bị loại vì lý do ghi bên cạnh (noindex, trùng nội dung, chuyển hướng…). Sửa nếu trang này cần lên Google." },
  error: { ...urlStatusMeta.error, hint: "Google mở trang bị lỗi. Mở thử trang; sửa xong thì bấm Kiểm tra lại." },
};
// Nguồn của lý do, như cột "Nguồn" của Google: website tự gây ra (sửa được ngay) hay do Google chưa xếp lịch.
const sourceOf = (status: SearchConsoleIndexStatus) => status === "excluded" || status === "error" ? "Website" : "Google";

/** Thay đổi so với khoảng liền trước cùng độ dài. Mũi tên chỉ hướng; "tốt hơn/kém hơn" chỉ ghi cho vị trí (số nhỏ là tốt). */
function change(current: number, previous: number, days: number, lowerIsBetter = false): ReactNode {
  const span = rangeLabels[days as SearchConsoleRangeDays] ?? `${days} ngày`;
  if (!previous || !current) return `Chưa đủ dữ liệu để so với ${span} trước`;
  const ratio = (current - previous) / previous;
  if (Math.abs(ratio) < 0.005) return `Không đổi so với ${span} trước`;
  const better = lowerIsBetter ? ratio < 0 : ratio > 0;
  return <>{ratio > 0 ? <ArrowUpRight aria-hidden="true" size={12} /> : <ArrowDownRight aria-hidden="true" size={12} />}{ratio > 0 ? "+" : "−"}{percent.format(Math.abs(ratio))} so với {span} trước{lowerIsBetter ? (better ? " (tốt hơn)" : " (kém hơn)") : ""}</>;
}

/** Bốn ô chỉ số kiêm công tắc: bấm để hiện/ẩn dải của chỉ số đó trong biểu đồ (luôn giữ ít nhất một). */
function MetricToggles({ report, selected, onToggle }: { report: Connected; selected: MetricKey[]; onToggle: (key: MetricKey) => void }) {
  return <div aria-label="Chọn chỉ số hiện trong biểu đồ" className="admin-gsc-metrics" role="group">
    {metricOrder.map((key) => {
      const meta = metricMeta[key];
      const on = selected.includes(key);
      const empty = (key === "ctr" || key === "position") && !report.totals.impressions;
      return <button aria-pressed={on} className="admin-gsc-metric" data-series={metricOrder.indexOf(key) + 1} disabled={on && selected.length === 1} key={key} onClick={() => onToggle(key)} title={on && selected.length === 1 ? "Biểu đồ cần ít nhất một chỉ số" : undefined} type="button">
        <span className="admin-gsc-metric__label"><span aria-hidden="true" className="admin-gsc-metric__check">{on ? <Check size={12} strokeWidth={3} /> : null}</span>{meta.label}</span>
        <strong>{empty ? "—" : meta.format(report.totals[key])}</strong>
        <small>{change(report.totals[key], report.previous[key], report.days, meta.lowerIsBetter)}</small>
      </button>;
    })}
  </div>;
}

function dailySeries(report: Connected, selected: MetricKey[]): { points: ChartPoint[]; series: ChartSeries[] } {
  const points = report.daily.map((day) => ({ key: day.date, axisLabel: trendAxisLabel(day.date, "day"), fullLabel: trendFullLabel(day.date, day.date, "day") }));
  const series = metricOrder.filter((key) => selected.includes(key)).map((key): ChartSeries => ({
    key, label: metricMeta[key].label, format: metricMeta[key].format, tone: (metricOrder.indexOf(key) + 1) as 1 | 2 | 3 | 4,
    // Tỉ lệ nhấp và vị trí không có nghĩa ở ngày không ai thấy website: để trống thay vì vẽ số 0.
    values: report.daily.map((day) => (key === "ctr" || key === "position") && !day.impressions ? null : day[key]),
    ...(key === "position" ? { invert: true, floor: 1 } : {}),
  }));
  return { points, series };
}

function PerformanceCard({ report, days, loading, onRange }: { report: Connected; days: SearchConsoleRangeDays; loading: boolean; onRange: (days: SearchConsoleRangeDays) => void }) {
  const [selected, setSelected] = useState<MetricKey[]>(["clicks", "impressions"]);
  const toggle = (key: MetricKey) => setSelected((current) => current.includes(key) ? current.length > 1 ? current.filter((item) => item !== key) : current : [...current, key]);
  const longer = ranges.find((value) => value > days);
  const { points, series } = dailySeries(report, selected);
  return <AdminCard className="admin-gsc-performance">
    <header>
      <div><h2>Hiệu suất trên Google Tìm kiếm</h2></div>
    </header>
    <div aria-busy={loading} className="admin-gsc-performance__body" data-loading={loading || undefined}>
      <MetricToggles onToggle={toggle} report={report} selected={selected} />
      {report.totals.impressions
        ? <SeriesPanels label={`Biểu đồ ${series.map((item) => item.label.toLocaleLowerCase("vi")).join(", ")} theo ngày, ${rangeLabels[days]}`} points={points} series={series} />
        : <div className="admin-gsc-empty">
          <p>Google chưa ghi nhận lượt hiển thị nào trong {rangeLabels[days]} này. Website vừa nối hoặc vừa đổi địa chỉ thường cần vài ngày đến vài tuần mới có số liệu; trong lúc chờ, xem tình trạng từng trang ở phần Lập chỉ mục.</p>
          {longer ? <AdminButton disabled={loading} onClick={() => onRange(longer)} size="sm" variant="secondary">Xem {rangeLabels[longer]}</AdminButton> : null}
        </div>}
    </div>
  </AdminCard>;
}

// Nhóm có nhiều lý do khác nhau (noindex, trùng, chuyển hướng, 404…) mới cần ghi lời Google cho từng trang; nhóm khác thì tên nhóm đã đủ.
const detailed = new Set<SearchConsoleIndexStatus>(["excluded", "error"]);

function IndexItemRow({ item, showReason = true }: { item: SearchConsoleIndexItem; /** Trong bảng lý do, dòng nhóm đã ghi lý do nên không lặp lại. */ showReason?: boolean }) {
  const crawled = when(item.lastCrawlAt);
  return <li>
    <a className="admin-link" href={item.url} rel="noreferrer" target="_blank">{item.path}<ExternalLink aria-hidden="true" size={12} /></a>
    <small>{[showReason && detailed.has(item.status) ? item.coverage : null, crawled ? `Google đọc lần cuối ${crawled}` : null, item.googleCanonical ? `Google chọn bản chính: ${item.googleCanonical}` : null].filter(Boolean).join(" · ") || "Google chưa đọc trang này"}</small>
  </li>;
}

/** Thanh chia phần: mỗi nhóm tình trạng một khúc theo số trang; chú thích ghi tên và số (màu không phải kênh duy nhất). */
function StatusBar({ groups, total }: { groups: Array<{ status: SearchConsoleIndexStatus; items: SearchConsoleIndexItem[] }>; total: number }) {
  const present = groups.filter((group) => group.items.length);
  return <div className="admin-gsc-status">
    <div aria-label={present.map((group) => `${indexStatusMeta[group.status].label}: ${group.items.length} trang`).join(", ")} className="admin-gsc-status__bar" role="img">
      {present.map((group) => <span data-status={group.status} key={group.status} style={{ flexGrow: group.items.length }} title={`${indexStatusMeta[group.status].label}: ${number.format(group.items.length)} trang`} />)}
    </div>
    <ul className="admin-gsc-status__legend">
      {present.map((group) => <li key={group.status}><span aria-hidden="true" data-status={group.status} /><strong>{number.format(group.items.length)}</strong>{indexStatusMeta[group.status].label}<small>{percent.format(group.items.length / Math.max(1, total))}</small></li>)}
    </ul>
  </div>;
}

/** Bảng "Lý do trang chưa có trên Google" như Google: lý do · nguồn · số trang; mở một dòng để xem cách xử lý và từng trang. */
function ReasonTable({ items }: { items: SearchConsoleIndexItem[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const reasons = [...items.reduce((map, item) => {
    const key = `${item.status}|${item.coverage}`;
    const entry = map.get(key) ?? { key, status: item.status, label: item.status === "excluded" || item.status === "error" ? item.coverage : indexStatusMeta[item.status].label, items: [] as SearchConsoleIndexItem[] };
    entry.items.push(item);
    return map.set(key, entry);
  }, new Map<string, { key: string; status: SearchConsoleIndexStatus; label: string; items: SearchConsoleIndexItem[] }>()).values()]
    // Lý do website tự sửa được lên trước, rồi nhiều trang trước.
    .sort((a, b) => Number(sourceOf(b.status) === "Website") - Number(sourceOf(a.status) === "Website") || b.items.length - a.items.length);
  if (!reasons.length) return <p className="admin-dashboard__empty">Mọi trang đã kiểm tra đều đã có trên Google.</p>;
  return <div className="admin-gsc-reasons">
    <h3>Lý do trang chưa có trên Google</h3>
    <table>
      <thead><tr><th scope="col">Lý do</th><th scope="col">Nguồn</th><th className="admin-gsc-reasons__count" scope="col">Trang</th></tr></thead>
      <tbody>{reasons.flatMap((reason) => {
        const expanded = open === reason.key;
        const rows = [<tr data-open={expanded || undefined} key={reason.key}>
          <th scope="row"><button aria-expanded={expanded} onClick={() => setOpen(expanded ? null : reason.key)} type="button"><ChevronDown aria-hidden="true" size={16} /><AdminStatusBadge tone={indexStatusMeta[reason.status].tone}>{indexStatusMeta[reason.status].label}</AdminStatusBadge>{reason.label === indexStatusMeta[reason.status].label ? null : <span className="admin-gsc-reasons__label">{reason.label}</span>}</button></th>
          <td>{sourceOf(reason.status)}</td>
          <td className="admin-gsc-reasons__count">{number.format(reason.items.length)}</td>
        </tr>];
        if (expanded) rows.push(<tr className="admin-gsc-reasons__detail" key={`${reason.key}:detail`}><td colSpan={3}>
          <p>{indexStatusMeta[reason.status].hint}</p>
          <ul className="admin-gsc-index__list">{reason.items.map((item) => <IndexItemRow item={item} key={item.url} showReason={false} />)}</ul>
        </td></tr>);
        return rows;
      })}</tbody>
    </table>
  </div>;
}

/** Diễn biến số trang qua các lần kiểm tra (từ lần thứ hai trở đi mới thành đường). */
function IndexHistory({ history }: { history: SearchConsoleIndexReport["history"] }) {
  // Ngày theo giờ Việt Nam (UTC+7) cho nhãn trục; khung nổi và bảng ghi đủ giờ kiểm tra.
  const points = history.map((entry) => ({ key: entry.checkedAt, axisLabel: trendAxisLabel(new Date(Date.parse(entry.checkedAt) + 7 * 3_600_000).toISOString().slice(0, 10), "day"), fullLabel: `Kiểm tra lúc ${dateTime.format(new Date(entry.checkedAt))}` }));
  const count = (entry: SearchConsoleIndexReport["history"][number], indexed: boolean) => Object.entries(entry.counts).reduce((sum, [status, value]) => (status === "indexed") === indexed ? sum + value : sum, 0);
  const pages = (value: number) => number.format(value);
  return <div className="admin-gsc-history">
    <h3>Diễn biến qua các lần kiểm tra</h3>
    <SeriesPanels label="Số trang đã có và chưa có trên Google qua các lần kiểm tra" panelHeight={96} points={points} series={[
      { key: "indexed", label: "Đã có trên Google", values: history.map((entry) => count(entry, true)), format: pages },
      { key: "pending", label: "Chưa có trên Google", values: history.map((entry) => count(entry, false)), format: pages },
    ]} />
  </div>;
}

/** Phần "Lập chỉ mục trang": tỉ lệ đã có trên Google, lý do trang khác chưa có (bảng), diễn biến qua các lần kiểm tra. */
export function IndexStatusView({ index, canCheck, checking, onCheck, now }: { index: SearchConsoleIndexReport | null; canCheck: boolean; checking: boolean; onCheck?: () => void; now?: number }) {
  const nextAllowed = index ? Date.parse(index.checkedAt) + searchConsoleIndexCheckGapMinutes * 60_000 : 0;
  const tooSoon = now !== undefined && nextAllowed > now;
  const groups = searchConsoleIndexStatuses.map((status) => ({ status, items: index?.items.filter((item) => item.status === status) ?? [] }));
  const indexed = groups[0].items;

  return <AdminCard className="admin-gsc-index">
    <header>
      <div>
        <h2>Lập chỉ mục trang</h2>
        <p>{index ? `${number.format(indexed.length)}/${number.format(index.items.length)} trang trong sơ đồ trang đã có trên Google · kiểm tra lúc ${dateTime.format(new Date(index.checkedAt))}` : "Hỏi Google từng trang trong sơ đồ trang: đã có trên Google chưa, chưa thì vì sao."}</p>
      </div>
      {canCheck && !index ? <AdminButton disabled={checking || tooSoon} leadingIcon={<RefreshCw aria-hidden="true" />} onClick={onCheck} variant="primary">{checking ? "Đang hỏi Google…" : "Kiểm tra ngay"}</AdminButton> : null}
    </header>
    {checking && !index ? <p aria-busy="true" className="admin-dashboard__empty">Đang hỏi Google từng trang, có thể mất 1–2 phút…</p> : null}
    {!index && !checking ? <p className="admin-dashboard__empty">{canCheck ? "Chưa kiểm tra lần nào." : "Chưa kiểm tra lần nào. Người có quyền sửa cài đặt bấm Kiểm tra ngay."}</p> : null}
    {index ? <div className="admin-gsc-index__body">
      <StatusBar groups={groups} total={index.items.length} />
      {index.total > index.items.length + index.failed ? <small className="admin-status-note">Sơ đồ trang có {number.format(index.total)} trang; mỗi lần chỉ hỏi {number.format(index.items.length + index.failed)} trang đầu.</small> : null}
      {index.failed ? <small className="admin-status-note">{number.format(index.failed)} trang Google chưa trả lời lần này; bấm Kiểm tra lại sau.</small> : null}
      <ReasonTable items={index.items.filter((item) => item.status !== "indexed")} />
      {index.history.length > 1 ? <IndexHistory history={index.history} /> : <small className="admin-status-note">Mỗi lần bấm Kiểm tra lại, CMS lưu số trang để vẽ diễn biến theo thời gian (cần từ hai lần).</small>}
      <small className="admin-status-note">Chỉ tính trang trong sơ đồ trang của website. Báo cáo Trang của Google còn đếm địa chỉ cũ, địa chỉ ngoài sơ đồ trang và cập nhật chậm vài ngày, nên số có thể lệch.</small>
    </div> : null}
  </AdminCard>;
}

/** Thẻ bảng xếp hạng ngắn (cụm tìm kiếm, trang): 5 dòng đầu, mở "Xem tất cả" để thấy đủ 10 dòng Google trả về. */
function TopCard<Row extends { clicks: number; impressions: number }>({ icon, title, hint, subtitle, firstColumn, rows, rowKey, label, empty, children }: { icon: ReactNode; title: string; hint: string; subtitle: string; firstColumn: string; rows: Row[]; rowKey: (row: Row) => string; label: (row: Row) => ReactNode; empty: string; children?: ReactNode }) {
  const [all, setAll] = useState(false);
  const shown = all ? rows : rows.slice(0, 5);
  return <AdminCard className="admin-gsc-top">
    <header>
      <span aria-hidden="true" className="admin-gsc-top__icon">{icon}</span>
      <div>
        <h2>{title}<AdminHelpTip label={`Giải thích: ${title}`}>{hint}</AdminHelpTip></h2>
        <p>{subtitle}</p>
      </div>
      {rows.length > 5 ? <button aria-expanded={all} className="admin-gsc-top__more" onClick={() => setAll(!all)} type="button">{all ? "Thu gọn" : `Xem tất cả (${rows.length})`}<ChevronRight aria-hidden="true" size={15} /></button> : null}
    </header>
    {rows.length ? <table className="admin-gsc-top__table">
      <thead><tr><th scope="col">{firstColumn}</th><th scope="col">Lượt nhấp</th><th scope="col">Lượt hiển thị</th></tr></thead>
      <tbody>{shown.map((row) => <tr key={rowKey(row)}><th scope="row">{label(row)}</th><td>{number.format(row.clicks)}</td><td>{number.format(row.impressions)}</td></tr>)}</tbody>
    </table> : <p className="admin-dashboard__empty">{empty}</p>}
    {children}
  </AdminCard>;
}

function TopQueries({ report }: { report: Connected }) {
  const span = rangeLabels[report.days as SearchConsoleRangeDays] ?? `${report.days} ngày`;
  return <TopCard empty="Chưa có cụm nào trong khoảng này. Google cần trang đã lên kết quả và có người thấy." firstColumn="Từ khóa" hint="Cụm từ khách gõ trên Google khiến website hiện ra trong kết quả, sắp theo lượt nhấp. Rê chuột vào từng cụm để xem vị trí trung bình." icon={<Search size={18} />} label={(item) => <span title={`Vị trí trung bình ${decimal.format(item.position)}`}>{item.query}</span>} rowKey={(item) => item.query} rows={report.topQueries} subtitle={`Cụm từ làm website hiện ra trong ${span}, nhiều lượt nhấp nhất trước.`} title="Khách gõ gì trên Google">
    {report.opportunities.length ? <div className="admin-gsc-opportunities">
      <h3>Nên sửa trước</h3>
      <ul>{report.opportunities.slice(0, 3).map((item) => <li key={`${item.reason}-${item.query}`}><strong>{item.query}</strong><small>{item.reason === "near_page_one" ? "Đang ở trang 2 (vị trí " + decimal.format(item.position) + "): cải thiện tiêu đề, mô tả, nội dung để lên trang đầu." : `Ở trang đầu nhưng chỉ ${percent.format(item.ctr)} người nhấp: viết lại tiêu đề và mô tả hấp dẫn hơn.`}</small></li>)}</ul>
    </div> : null}
  </TopCard>;
}

function TopPages({ report, website }: { report: Connected; website?: string | null }) {
  const origin = website && URL.canParse(website) ? new URL(website).origin : null;
  const span = rangeLabels[report.days as SearchConsoleRangeDays] ?? `${report.days} ngày`;
  return <TopCard empty="Chưa có trang nào được Google ghi nhận lượt hiển thị trong khoảng này." firstColumn="URL" hint="Các trang của website hiện trong kết quả Google nhiều nhất, sắp theo lượt hiển thị." icon={<BarChart3 size={18} />} label={(item) => origin && item.path.startsWith("/") ? <a className="admin-link" href={origin + item.path} rel="noreferrer" target="_blank">{item.path}</a> : item.path} rowKey={(item) => item.path} rows={report.topPages} subtitle={`Trang website hiện trên Google nhiều nhất trong ${span}.`} title="Trang được thấy nhiều nhất" />;
}

function Sitemaps({ report, canManage, removing, onRemove }: { report: Connected; canManage: boolean; removing: string | null; onRemove?: (path: string) => void }) {
  return <AdminCard>
    <header><div><h2>Sơ đồ trang đã gửi</h2><p>Danh sách trang website báo cho Google</p></div></header>
    {report.sitemapProblem ? <AdminNotice tone="warning">{report.sitemapProblem}</AdminNotice> : null}
    {report.sitemaps.length ? <ul className="admin-gsc-sitemaps">{report.sitemaps.map((item) => {
      const tone: Tone = item.errors ? "error" : item.warnings ? "warning" : item.lastDownloaded ? "success" : "info";
      const label = item.errors ? `${number.format(item.errors)} lỗi` : item.warnings ? `${number.format(item.warnings)} cảnh báo` : item.lastDownloaded ? "Google đã đọc" : "Chờ Google đọc";
      return <li key={item.path}>
        <div>
          <a className="admin-link" href={item.path} rel="noreferrer" target="_blank">{item.path}</a><AdminStatusBadge tone={tone}>{label}</AdminStatusBadge>
          {!item.current ? <AdminStatusBadge tone="neutral">Sơ đồ cũ</AdminStatusBadge> : null}
          {!item.current && canManage ? <AdminButton disabled={removing !== null} leadingIcon={<Trash2 aria-hidden="true" />} onClick={() => onRemove?.(item.path)} size="sm" variant="secondary">{removing === item.path ? "Đang gỡ…" : "Gỡ khỏi Google"}</AdminButton> : null}
        </div>
        {!item.current ? <small>Không phải sơ đồ trang của website hiện tại (thường còn lại từ website cũ). Gỡ đi để Google khỏi đọc địa chỉ cũ và báo lỗi.</small> : null}
        <small>{item.submitted ? `${number.format(item.submitted)} trang · ` : ""}Gửi lúc {when(item.lastSubmitted) ?? "—"} · {item.lastDownloaded ? `Google đọc lúc ${when(item.lastDownloaded)}` : "Google chưa đọc (thường trong 1–2 ngày)"}</small>
      </li>;
    })}</ul> : !report.sitemapProblem ? <p className="admin-dashboard__empty">Chưa gửi sơ đồ trang nào. Mở Quản lý kết nối ở dải Đã kết nối, bấm “Làm lại” ở khung tài khoản Google để gửi.</p> : null}
  </AdminCard>;
}

type ManageTab = "urls" | "sitemaps";

/** Thẻ hai tab: bảng URL (tình trạng từng trang, kiểm tra lại) và sơ đồ trang đã gửi. Thông tin kết nối mở bằng nút Quản lý kết nối ở dải Đã kết nối. */
function ManageCard({ index, canCheck, checking, inspecting, now, onCheck, onInspect, sitemaps }: { index: SearchConsoleIndexReport | null; canCheck: boolean; checking: boolean; inspecting: readonly string[]; now?: number; onCheck?: () => void; onInspect?: (urls: string[]) => void; sitemaps: ReactNode }) {
  const [tab, setTab] = useState<ManageTab>("urls");
  const total = index ? index.items.length + index.unchecked.length : 0;
  const nextAllowed = index ? Date.parse(index.checkedAt) + searchConsoleIndexCheckGapMinutes * 60_000 : 0;
  const tooSoonUntil = now !== undefined && nextAllowed > now ? new Date(nextAllowed).toISOString() : null;
  return <AdminCard className="admin-gsc-manage admin-card--flush">
    <AdminFilterTabs ariaLabel="Quản lý trên Google" items={[{ value: "urls", label: index ? `Quản lý URL (${number.format(total)})` : "Quản lý URL" }, { value: "sitemaps", label: "Sơ đồ trang" }]} onValueChange={setTab} value={tab} />
    <div className="admin-gsc-manage__panel" role="tabpanel">
      {tab === "urls"
        ? index ? <SearchConsoleUrlTable canCheck={canCheck} checking={checking} index={index} inspecting={inspecting} onCheckAll={onCheck} onInspect={onInspect} tooSoonUntil={tooSoonUntil} />
          : <p className="admin-dashboard__empty">Chưa hỏi Google về các trang. {canCheck ? "Bấm Kiểm tra ngay ở phần Lập chỉ mục trang." : "Người có quyền sửa cài đặt bấm Kiểm tra ngay ở phần Lập chỉ mục trang."}</p>
        : <div className="admin-gsc-manage__settings">{sitemaps}</div>}
    </div>
  </AdminCard>;
}

/** Phần hiển thị thuần của báo cáo (tách để kiểm thử và xem thử không cần Backend). */
export function SearchConsoleReportView({ report, index, canCheck, checking = false, onCheck, now, removing = null, onRemoveSitemap, days, loading = false, onRange, website, inspecting = [], onInspect }: { report: SearchConsoleReport; index: SearchConsoleIndexReport | null; canCheck: boolean; checking?: boolean; onCheck?: () => void; now?: number; removing?: string | null; onRemoveSitemap?: (path: string) => void; days?: SearchConsoleRangeDays; loading?: boolean; onRange?: (days: SearchConsoleRangeDays) => void; /** Địa chỉ website, để mở trang ở bảng Trang được thấy nhiều nhất. */ website?: string | null; inspecting?: readonly string[]; onInspect?: (urls: string[]) => void }) {
  if (report.connection !== "connected") return null;
  const range = days ?? (report.days as SearchConsoleRangeDays) ?? 28;
  return <div className="grid gap-4">
    <PerformanceCard days={range} loading={loading} onRange={(value) => onRange?.(value)} report={report} />
    <IndexStatusView canCheck={canCheck} checking={checking} index={index} now={now} onCheck={onCheck} />
    <ManageCard canCheck={canCheck} checking={checking} index={index} inspecting={inspecting} now={now} onCheck={onCheck} onInspect={onInspect} sitemaps={<Sitemaps canManage={canCheck} onRemove={onRemoveSitemap} removing={removing} report={report} />} />
    <div className="admin-gsc-columns" data-loading={loading || undefined}>
      <TopQueries report={report} />
      <TopPages report={report} website={website} />
    </div>
  </div>;
}

type Loaded = { report: SearchConsoleReport; index: SearchConsoleIndexReport | null };

const indexStatusUrl = "/api/v1/admin/search-console/index-status";
// Hỏi cả sơ đồ trang lâu quá thì Backend trả 202 và hỏi tiếp; CMS hỏi lại trạng thái mỗi vài giây, tối đa 5 phút.
const indexPollMilliseconds = 4_000;
const indexPollLimitMilliseconds = 5 * 60_000;
// Backend hỏi 6 trang cùng lúc: 12 trang là hai lượt, xong trong hạn chờ của lớp chuyển tiếp.
const inspectChunk = Math.min(12, searchConsoleInspectBatchLimit);

/** Lỗi của lần hỏi chạy nền (đọc được từ trạng thái Backend), để báo đúng lời nhắc thay vì "Không kết nối được máy chủ". */
class IndexCheckFailure extends Error {}

/** Chờ lần hỏi cả sơ đồ trang đang chạy ở Backend xong; trả kết quả mới, hoặc ném IndexCheckFailure. Dừng khi alive() sai (rời màn). */
async function waitForIndexCheck(alive: () => boolean): Promise<unknown> {
  const deadline = Date.now() + indexPollLimitMilliseconds;
  while (Date.now() < deadline && alive()) {
    await new Promise((resolve) => setTimeout(resolve, indexPollMilliseconds));
    const status = await requestAdminJson(indexStatusUrl, "GET", undefined, "Không đọc được tình trạng kiểm tra.", { cache: "no-store" }) as { index?: unknown; checking?: boolean; failure?: string | null } | null;
    if (status?.checking) continue;
    if (status?.failure) throw new IndexCheckFailure(status.failure);
    return status?.index;
  }
  throw new IndexCheckFailure("Google trả lời chậm, việc kiểm tra vẫn đang chạy. Tải lại màn sau ít phút để xem kết quả.");
}

async function loadReport(days: SearchConsoleRangeDays, refresh = false): Promise<Loaded> {
  const body = await requestAdminJson(`/api/v1/admin/search-console?report=1&days=${days}${refresh ? "&refresh=1" : ""}`, "GET", undefined, "Không lấy được báo cáo Google Search Console.", { cache: "no-store" }) as { report?: SearchConsoleReport; index?: unknown } | null;
  const index = searchConsoleIndexReportSchema.safeParse(body?.index);
  return { report: body?.report ?? { connection: "error", message: "Không lấy được báo cáo Google Search Console." }, index: index.success ? index.data : null };
}

/**
 * Tải báo cáo theo khoảng đã chọn; lần đầu chưa hỏi tình trạng trang thì tự hỏi (nếu có quyền) để màn không trống.
 * Vẽ luôn phần đầu màn (khoảng thời gian áp cho mọi số liệu) và dải "Đã kết nối" kèm nút đồng bộ lại.
 */
export function SearchConsoleReportSection({ connection, settings }: { connection: SearchConsoleConnectionInfo; /** Khung kết nối (tài khoản Google, ngắt kết nối, kiểm tra đọc số liệu, khóa): mở bằng nút Quản lý kết nối ở dải Đã kết nối. */ settings?: ReactNode }) {
  const [state, setState] = useState<Loaded | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [inspecting, setInspecting] = useState<string[]>([]);
  const [days, setDays] = useState<SearchConsoleRangeDays>(28);
  // Tăng khi bấm Thử lại sau lần tải đầu bị lỗi: chạy lại việc tải báo cáo.
  const [attempt, setAttempt] = useState(0);
  // Khoảng của báo cáo đang hiện; khác khoảng vừa chọn nghĩa là đang tải (giữ báo cáo cũ mờ đi, không nháy trống).
  const [loadedDays, setLoadedDays] = useState<SearchConsoleRangeDays | null>(null);
  const loading = loadedDays !== null && loadedDays !== days;
  const lastDays = useRef<SearchConsoleRangeDays>(28);
  const [checking, setChecking] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const { confirm } = useAdminConfirm();
  // Mốc thời gian để biết đã được kiểm tra lại chưa (Google giới hạn lượt hỏi); cập nhật sau mỗi lần tải/kiểm tra.
  const [now, setNow] = useState(() => Date.now());
  const autoChecked = useRef(false);
  // Đã có báo cáo đang hiện: lỗi khi đổi khoảng chỉ báo nổi, giữ nguyên màn.
  const shown = useRef(false);
  const { can } = useOptionalAdminPermissions();
  const canCheck = can("settings.update");
  const { show } = useAdminToast();
  // Còn ở màn này không: rời màn thì thôi chờ lần hỏi chạy nền.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  const check = useCallback(async (silent = false) => {
    setChecking(true);
    try {
      const body = await requestAdminJson(indexStatusUrl, "POST", {}, "Không hỏi được Google lúc này.", { cache: "no-store" }) as { index?: unknown; running?: boolean } | null;
      const index = body?.running ? await waitForIndexCheck(() => alive.current) : body?.index;
      const parsed = searchConsoleIndexReportSchema.safeParse(index);
      if (parsed.success) {
        setState((current) => current ? { ...current, index: parsed.data } : current);
        if (!silent) show("Đã cập nhật tình trạng các trang trên Google.", "success");
      }
    } catch (error) {
      if (alive.current) show(error instanceof AdminApiError || error instanceof IndexCheckFailure ? error.message : "Không kết nối được máy chủ.", "error");
    } finally {
      setChecking(false);
      setNow(Date.now());
    }
  }, [show]);

  useEffect(() => {
    let cancelled = false;
    loadReport(days)
      .then(({ report, index }) => {
        if (cancelled) return;
        // Đổi khoảng mà Google lỗi thì giữ báo cáo đang xem và báo bằng thông báo nổi, không xóa cả màn.
        if (report.connection === "error" && shown.current) { show(report.message, "error"); setDays(lastDays.current); return; }
        shown.current = report.connection === "connected";
        lastDays.current = days;
        setState({ report, index });
        if (report.connection === "connected" && !index && canCheck && !autoChecked.current) { autoChecked.current = true; void check(true); }
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        const message = error instanceof AdminApiError ? error.message : "Không lấy được báo cáo Google Search Console.";
        if (shown.current) { show(message, "error"); setDays(lastDays.current); }
        else setState({ report: { connection: "error", message }, index: null });
      })
      .finally(() => { if (!cancelled) setLoadedDays(lastDays.current); });
    return () => { cancelled = true; };
  }, [attempt, canCheck, check, days, show]);

  // Hỏi Google riêng các trang đã chọn, từng lượt inspectChunk trang (Backend nhận tối đa searchConsoleInspectBatchLimit; lượt nhỏ để mỗi yêu cầu xong trong vài giây); lượt nào lỗi thì dừng và báo.
  async function inspect(urls: string[]) {
    setInspecting(urls);
    let done = 0;
    try {
      for (let start = 0; start < urls.length; start += inspectChunk) {
        const batch = urls.slice(start, start + inspectChunk);
        const body = await requestAdminJson(indexStatusUrl, "POST", { urls: batch }, "Không hỏi được Google lúc này.", { cache: "no-store" }) as { index?: unknown } | null;
        const parsed = searchConsoleIndexReportSchema.safeParse(body?.index);
        if (parsed.success) setState((current) => current ? { ...current, index: parsed.data } : current);
        done += batch.length;
        setInspecting(urls.slice(done));
      }
      show(urls.length === 1 ? "Đã kiểm tra lại trang trên Google." : `Đã kiểm tra lại ${urls.length} trang trên Google.`, "success");
    } catch (error) {
      show(error instanceof AdminApiError ? error.message : "Không kết nối được máy chủ.", "error");
    } finally {
      setInspecting([]);
      setNow(Date.now());
    }
  }

  // Lấy mới số liệu của khoảng đang xem từ Google (bỏ bản nhớ tạm); lỗi thì giữ số liệu đang hiện.
  async function sync() {
    setSyncing(true);
    try {
      const loaded = await loadReport(days, true);
      if (loaded.report.connection === "error") { show(loaded.report.message, "error"); return; }
      setState((current) => ({ report: loaded.report, index: loaded.index ?? current?.index ?? null }));
      show("Đã đồng bộ số liệu mới nhất từ Google.", "success");
    } catch (error) {
      show(error instanceof AdminApiError ? error.message : "Không kết nối được máy chủ.", "error");
    } finally {
      setSyncing(false);
      setNow(Date.now());
    }
  }

  async function removeSitemap(path: string) {
    if (!await confirm({ title: "Gỡ sơ đồ trang cũ khỏi Google?", message: `Google sẽ thôi đọc ${path}. Website không thay đổi; sơ đồ trang hiện tại vẫn giữ.`, confirmLabel: "Gỡ khỏi Google", tone: "danger" })) return;
    setRemoving(path);
    try {
      await requestAdminJson(`/api/v1/admin/search-console/sitemaps?path=${encodeURIComponent(path)}`, "DELETE", undefined, "Không gỡ được sơ đồ trang.", { cache: "no-store" });
      setState((current) => current && current.report.connection === "connected" ? { ...current, report: { ...current.report, sitemaps: current.report.sitemaps.filter((item) => item.path !== path) } } : current);
      show("Đã gỡ sơ đồ trang cũ khỏi Google.", "success");
    } catch (error) {
      show(error instanceof AdminApiError ? error.message : "Không kết nối được máy chủ.", "error");
    } finally {
      setRemoving(null);
    }
  }

  const report = state?.report.connection === "connected" ? state.report : null;
  const sitemap = report?.sitemaps.find((item) => item.current)?.path ?? connection.sitemap;
  return <div className="grid gap-4">
    <SearchConsolePageHeader actions={report ? <SearchConsoleRangeMenu days={days} disabled={loading || syncing} onChange={setDays} period={report.days === days ? report.period : undefined} /> : null} />
    <SearchConsoleConnectionStrip connection={{ ...connection, sitemap }} manage={settings ? <ConnectionPanelButton description="Tài khoản Google đang nối, kết nối lại hoặc ngắt kết nối, kiểm tra đọc số liệu và khóa kết nối." title="Kết nối Google Search Console">{settings}</ConnectionPanelButton> : null} onSync={report ? () => void sync() : undefined} syncedAt={report?.fetchedAt ?? null} syncing={syncing || loading} />
    {!state ? <p aria-busy="true" className="admin-dashboard__empty">Đang lấy số liệu từ Google…</p>
      : state.report.connection === "error" ? <div className="grid justify-items-start gap-3"><AdminNotice tone="error">{state.report.message}</AdminNotice><AdminButton leadingIcon={<RefreshCw aria-hidden="true" />} onClick={() => { setState(null); setAttempt((value) => value + 1); }} variant="secondary">Thử lại</AdminButton></div>
      : <SearchConsoleReportView canCheck={canCheck} checking={checking} days={days} index={state.index} inspecting={inspecting} loading={loading} now={now} onCheck={() => void check()} onInspect={(urls) => void inspect(urls)} onRange={setDays} onRemoveSitemap={(path) => void removeSitemap(path)} removing={removing} report={state.report} website={connection.website} />}
  </div>;
}
