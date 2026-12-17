"use client";

import { ArrowDownRight, ArrowUpRight, ExternalLink, RefreshCw, Trash2 } from "lucide-react";
import React, { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import {
  searchConsoleIndexCheckGapMinutes, searchConsoleIndexReportSchema, searchConsoleIndexStatuses,
  type SearchConsoleIndexItem, type SearchConsoleIndexReport, type SearchConsoleIndexStatus, type SearchConsoleReport, type SearchConsoleTotals,
} from "@iorder/shared/server/search-console/search-console.contract";

import { AdminApiError, requestAdminJson } from "../../lib/admin-api";
import { BarRow } from "./analytics-status";
import { DayBars } from "./dashboard-charts";
import { AdminButton } from "./ui/admin-button";
import { AdminCard } from "./ui/admin-card";
import { AdminNotice, AdminStatusBadge, useAdminToast } from "./ui/admin-feedback";
import { useAdminConfirm } from "./ui/admin-confirm-dialog";
import { useOptionalAdminPermissions } from "./ui/admin-permissions";

// Màn Google Search Console sau khi đã nối: Google thấy website thế nào (lượt hiện/bấm, cụm khách gõ, trang được thấy), trang nào đã có
// trên Google và vì sao trang khác chưa có, sơ đồ trang Google đã đọc chưa. Website mới nối thì số liệu tìm kiếm còn trống vài ngày,
// nhưng tình trạng từng trang và sơ đồ trang có ngay.

type Connected = Extract<SearchConsoleReport, { connection: "connected" }>;

const number = new Intl.NumberFormat("vi-VN");
const decimal = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
const percent = new Intl.NumberFormat("vi-VN", { style: "percent", maximumFractionDigits: 1 });
const dateTime = new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Ho_Chi_Minh" });
const shortDate = (value: string) => value.split("-").reverse().join("/");
const when = (value: string | null) => value ? dateTime.format(new Date(value)) : null;

type Tone = "success" | "warning" | "info" | "neutral" | "error";
export const indexStatusMeta: Record<SearchConsoleIndexStatus, { label: string; tone: Tone; hint: string }> = {
  indexed: { label: "Đã có trên Google", tone: "success", hint: "Trang đã nằm trong kết quả tìm kiếm của Google." },
  crawled_not_indexed: { label: "Google đã đọc, chưa đưa lên", tone: "warning", hint: "Google thấy trang chưa đủ giá trị riêng: thêm nội dung cụ thể, ảnh thật, câu hỏi khách hay hỏi và liên kết tới trang này từ trang khác." },
  discovered_not_indexed: { label: "Google biết, chưa đọc", tone: "info", hint: "Google đã thấy địa chỉ nhưng xếp lịch đọc sau, thường gặp ở website mới. Liên kết tới trang này từ trang chủ hoặc menu giúp nhanh hơn." },
  unknown: { label: "Google chưa biết", tone: "neutral", hint: "Sơ đồ trang đã gửi; Google thường tìm tới trong vài ngày đến vài tuần. Không cần làm gì thêm." },
  excluded: { label: "Google không đưa lên", tone: "warning", hint: "Trang bị loại vì lý do ghi bên cạnh (noindex, trùng nội dung, chuyển hướng…). Sửa nếu trang này cần lên Google." },
  error: { label: "Google đọc bị lỗi", tone: "error", hint: "Google mở trang bị lỗi. Mở thử trang; sửa xong thì bấm Kiểm tra lại." },
};

/** Thay đổi so với 28 ngày trước. `lowerIsBetter` cho hạng trung bình (số nhỏ là tốt). */
function change(current: number, previous: number, lowerIsBetter = false): ReactNode {
  if (!previous || !current) return "Chưa đủ dữ liệu để so sánh";
  const ratio = (current - previous) / previous;
  if (Math.abs(ratio) < 0.005) return "Không đổi so với 28 ngày trước";
  const better = lowerIsBetter ? ratio < 0 : ratio > 0;
  return <>{ratio > 0 ? <ArrowUpRight aria-hidden="true" size={12} /> : <ArrowDownRight aria-hidden="true" size={12} />}{ratio > 0 ? "+" : "−"}{percent.format(Math.abs(ratio))} so với 28 ngày trước{lowerIsBetter ? (better ? " (tốt hơn)" : " (kém hơn)") : ""}</>;
}

function MetricTiles({ totals, previous }: { totals: SearchConsoleTotals; previous: SearchConsoleTotals }) {
  const items = [
    { label: "Lượt hiện trên Google", value: number.format(totals.impressions), note: change(totals.impressions, previous.impressions) },
    { label: "Lượt bấm vào website", value: number.format(totals.clicks), note: change(totals.clicks, previous.clicks) },
    { label: "Tỉ lệ bấm", value: totals.impressions ? percent.format(totals.ctr) : "—", note: change(totals.ctr, previous.ctr) },
    { label: "Hạng trung bình", value: totals.impressions ? decimal.format(totals.position) : "—", note: change(totals.position, previous.position, true) },
  ];
  return <section aria-label="Số liệu 28 ngày" className="admin-metric-grid"><div>
    {items.map((item) => <div className="admin-metric-card" key={item.label}><small>{item.label}</small><strong>{item.value}</strong><span className="admin-metric-card__note">{item.note}</span></div>)}
  </div></section>;
}

// Nhóm có nhiều lý do khác nhau (noindex, trùng, chuyển hướng, 404…) mới cần ghi lời Google cho từng trang; nhóm khác thì tên nhóm đã đủ.
const detailed = new Set<SearchConsoleIndexStatus>(["excluded", "error"]);

function IndexItemRow({ item }: { item: SearchConsoleIndexItem }) {
  const crawled = when(item.lastCrawlAt);
  return <li>
    <a className="admin-link" href={item.url} rel="noreferrer" target="_blank">{item.path}<ExternalLink aria-hidden="true" size={12} /></a>
    <small>{[detailed.has(item.status) ? item.coverage : null, crawled ? `Google đọc lần cuối ${crawled}` : null, item.googleCanonical ? `Google chọn bản chính: ${item.googleCanonical}` : null].filter(Boolean).join(" · ") || "Google chưa đọc trang này"}</small>
  </li>;
}

/** Khung "Trang trên Google": đếm theo nhóm, liệt kê trang chưa có trên Google kèm lý do và cách xử lý. */
export function IndexStatusView({ index, canCheck, checking, onCheck, now }: { index: SearchConsoleIndexReport | null; canCheck: boolean; checking: boolean; onCheck?: () => void; now?: number }) {
  const nextAllowed = index ? Date.parse(index.checkedAt) + searchConsoleIndexCheckGapMinutes * 60_000 : 0;
  const tooSoon = now !== undefined && nextAllowed > now;
  const groups = searchConsoleIndexStatuses.map((status) => ({ status, items: index?.items.filter((item) => item.status === status) ?? [] }));
  const indexed = groups[0].items.length;
  const pending = groups.filter((group) => group.status !== "indexed" && group.items.length);

  return <AdminCard className="admin-gsc-index">
    <header>
      <div>
        <h2>Trang trên Google</h2>
        <p>{index ? `${number.format(indexed)}/${number.format(index.items.length)} trang đã có trên Google · kiểm tra lúc ${dateTime.format(new Date(index.checkedAt))}` : "Hỏi Google từng trang trong sơ đồ trang: đã có trên Google chưa, chưa thì vì sao."}</p>
      </div>
      {canCheck ? <AdminButton disabled={checking || tooSoon} leadingIcon={<RefreshCw aria-hidden="true" />} onClick={onCheck} title={tooSoon ? `Google giới hạn số lần hỏi: kiểm tra lại được sau ${dateTime.format(new Date(nextAllowed))}` : undefined} variant={index ? "secondary" : "primary"}>{checking ? "Đang hỏi Google…" : index ? "Kiểm tra lại" : "Kiểm tra ngay"}</AdminButton> : null}
    </header>
    {checking ? <p aria-busy="true" className="admin-dashboard__empty">Đang hỏi Google từng trang, khoảng 20–40 giây…</p> : null}
    {!index && !checking ? <p className="admin-dashboard__empty">{canCheck ? "Chưa kiểm tra lần nào." : "Chưa kiểm tra lần nào. Người có quyền sửa cài đặt bấm Kiểm tra ngay."}</p> : null}
    {index ? <>
      <ul aria-label="Số trang theo tình trạng" className="admin-gsc-index__counts">
        {groups.filter((group) => group.items.length).map((group) => <li key={group.status}><AdminStatusBadge tone={indexStatusMeta[group.status].tone}>{indexStatusMeta[group.status].label}</AdminStatusBadge><strong>{number.format(group.items.length)}</strong></li>)}
      </ul>
      {index.total > index.items.length + index.failed ? <small className="admin-status-note">Sơ đồ trang có {number.format(index.total)} trang; mỗi lần chỉ hỏi {number.format(index.items.length + index.failed)} trang đầu.</small> : null}
      {index.failed ? <small className="admin-status-note">{number.format(index.failed)} trang Google chưa trả lời lần này; bấm Kiểm tra lại sau.</small> : null}
      {pending.map((group) => <section className="admin-gsc-index__group" key={group.status}>
        <h3><AdminStatusBadge tone={indexStatusMeta[group.status].tone}>{indexStatusMeta[group.status].label}</AdminStatusBadge> {number.format(group.items.length)} trang</h3>
        <p>{indexStatusMeta[group.status].hint}</p>
        <ul className="admin-gsc-index__list">{group.items.map((item) => <IndexItemRow item={item} key={item.url} />)}</ul>
      </section>)}
      {indexed ? <details className="admin-gsc-index__group">
        <summary className="admin-link">Xem {number.format(indexed)} trang đã có trên Google</summary>
        <ul className="admin-gsc-index__list">{groups[0].items.map((item) => <IndexItemRow item={item} key={item.url} />)}</ul>
      </details> : null}
    </> : null}
  </AdminCard>;
}

function TopQueries({ report }: { report: Connected }) {
  const max = Math.max(1, ...report.topQueries.map((item) => item.impressions));
  return <AdminCard>
    <header><div><h2>Khách gõ gì trên Google</h2><p>Cụm tìm kiếm làm website hiện ra, nhiều lượt bấm nhất trước</p></div></header>
    {report.topQueries.length ? <ol className="admin-bar-list">{report.topQueries.map((item) => <BarRow fraction={item.impressions / max} key={item.query} title={`${item.query}: ${number.format(item.impressions)} lượt hiện, ${number.format(item.clicks)} lượt bấm, hạng ${decimal.format(item.position)}`} value={`${number.format(item.clicks)} bấm · ${number.format(item.impressions)} hiện`}>{item.query}<span className="admin-text-muted ml-2 text-xs">hạng {decimal.format(item.position)}</span></BarRow>)}</ol>
      : <p className="admin-dashboard__empty">Chưa có cụm nào. Google cần trang đã lên kết quả và có người thấy, thường vài ngày đến vài tuần sau khi nối.</p>}
    {report.opportunities.length ? <div className="admin-gsc-opportunities">
      <h3>Nên sửa trước</h3>
      <ul>{report.opportunities.slice(0, 5).map((item) => <li key={`${item.reason}-${item.query}`}><strong>{item.query}</strong><small>{item.reason === "near_page_one" ? "Đang ở trang 2 (hạng " + decimal.format(item.position) + "): cải thiện tiêu đề, mô tả, nội dung để lên trang đầu." : `Ở trang đầu nhưng chỉ ${percent.format(item.ctr)} người bấm: viết lại tiêu đề và mô tả hấp dẫn hơn.`}</small></li>)}</ul>
    </div> : null}
  </AdminCard>;
}

function TopPages({ report }: { report: Connected }) {
  const max = Math.max(1, ...report.topPages.map((item) => item.impressions));
  return <AdminCard>
    <header><div><h2>Trang được thấy nhiều nhất</h2><p>Theo lượt hiện trên Google trong 28 ngày</p></div></header>
    {report.topPages.length ? <ol className="admin-bar-list">{report.topPages.map((item) => <BarRow fraction={item.impressions / max} key={item.path} title={`${item.path}: ${number.format(item.impressions)} lượt hiện, ${number.format(item.clicks)} lượt bấm`} value={`${number.format(item.clicks)} bấm · ${number.format(item.impressions)} hiện`}>{item.path}</BarRow>)}</ol>
      : <p className="admin-dashboard__empty">Chưa có trang nào được Google ghi nhận lượt hiện.</p>}
  </AdminCard>;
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
    })}</ul> : !report.sitemapProblem ? <p className="admin-dashboard__empty">Chưa gửi sơ đồ trang nào. Bấm “Làm lại” ở khung Kết nối bằng tài khoản Google để gửi.</p> : null}
  </AdminCard>;
}

/** Phần hiển thị thuần của báo cáo (tách để kiểm thử và xem thử không cần Backend). */
export function SearchConsoleReportView({ report, index, canCheck, checking = false, onCheck, now, removing = null, onRemoveSitemap }: { report: SearchConsoleReport; index: SearchConsoleIndexReport | null; canCheck: boolean; checking?: boolean; onCheck?: () => void; now?: number; removing?: string | null; onRemoveSitemap?: (path: string) => void }) {
  if (report.connection !== "connected") return null;
  return <div className="grid gap-4">
    <AdminCard>
      <header><div><h2>Google thấy website thế nào</h2><p>28 ngày, {shortDate(report.period.startDate)} – {shortDate(report.period.endDate)} (Google chậm 2–3 ngày) · thuộc tính {report.property}</p></div></header>
      <div className="grid gap-4">
        <MetricTiles previous={report.previous} totals={report.totals} />
        {report.totals.impressions ? <DayBars days={report.daily.map((day) => ({ date: day.date, count: day.impressions }))} emptyText="" unit="lượt hiện" />
          : <p className="admin-dashboard__empty">Google chưa ghi nhận lượt hiện nào trong 28 ngày này. Website vừa nối thường cần vài ngày đến vài tuần mới có số liệu; trong lúc chờ, xem tình trạng từng trang ở khung dưới.</p>}
      </div>
    </AdminCard>
    <IndexStatusView canCheck={canCheck} checking={checking} index={index} now={now} onCheck={onCheck} />
    <div className="admin-gsc-columns">
      <TopQueries report={report} />
      <TopPages report={report} />
    </div>
    <Sitemaps canManage={canCheck} onRemove={onRemoveSitemap} removing={removing} report={report} />
  </div>;
}

/** Tải báo cáo; lần đầu chưa hỏi tình trạng trang thì tự hỏi (nếu có quyền) để màn không trống. */
export function SearchConsoleReportSection() {
  const [state, setState] = useState<{ report: SearchConsoleReport; index: SearchConsoleIndexReport | null } | null>(null);
  const [checking, setChecking] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const { confirm } = useAdminConfirm();
  // Mốc thời gian để biết đã được kiểm tra lại chưa (Google giới hạn lượt hỏi); cập nhật sau mỗi lần tải/kiểm tra.
  const [now, setNow] = useState(() => Date.now());
  const autoChecked = useRef(false);
  const { can } = useOptionalAdminPermissions();
  const canCheck = can("settings.update");
  const { show } = useAdminToast();

  const check = useCallback(async (silent = false) => {
    setChecking(true);
    try {
      const body = await requestAdminJson("/api/v1/admin/search-console/index-status", "POST", {}, "Không hỏi được Google lúc này.", { cache: "no-store" }) as { index?: unknown } | null;
      const parsed = searchConsoleIndexReportSchema.safeParse(body?.index);
      if (parsed.success) {
        setState((current) => current ? { ...current, index: parsed.data } : current);
        if (!silent) show("Đã cập nhật tình trạng các trang trên Google.", "success");
      }
    } catch (error) {
      show(error instanceof AdminApiError ? error.message : "Không kết nối được máy chủ.", "error");
    } finally {
      setChecking(false);
      setNow(Date.now());
    }
  }, [show]);

  useEffect(() => {
    let cancelled = false;
    requestAdminJson("/api/v1/admin/search-console?report=1", "GET", undefined, "Không lấy được báo cáo Google Search Console.", { cache: "no-store" })
      .then((body) => {
        if (cancelled) return;
        const value = body as { report?: SearchConsoleReport; index?: unknown } | null;
        const index = searchConsoleIndexReportSchema.safeParse(value?.index);
        const report = value?.report ?? { connection: "error" as const, message: "Không lấy được báo cáo Google Search Console." };
        setState({ report, index: index.success ? index.data : null });
        if (report.connection === "connected" && !index.success && canCheck && !autoChecked.current) { autoChecked.current = true; void check(true); }
      })
      .catch((error: unknown) => { if (!cancelled) setState({ report: { connection: "error", message: error instanceof AdminApiError ? error.message : "Không lấy được báo cáo Google Search Console." }, index: null }); });
    return () => { cancelled = true; };
  }, [canCheck, check]);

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

  if (!state) return <p aria-busy="true" className="admin-dashboard__empty">Đang lấy số liệu từ Google…</p>;
  if (state.report.connection === "error") return <AdminNotice tone="error">{state.report.message}</AdminNotice>;
  return <SearchConsoleReportView canCheck={canCheck} checking={checking} index={state.index} now={now} onCheck={() => void check()} onRemoveSitemap={(path) => void removeSitemap(path)} removing={removing} report={state.report} />;
}
