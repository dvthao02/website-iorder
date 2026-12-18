import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";

import type { AnalyticsBreakdownItem, AnalyticsOverview, AnalyticsTotals } from "@iorder/shared/server/analytics/analytics.service";

import { analyticsPageLabel } from "../../lib/analytics-page-label";

import { TrafficChart } from "./traffic-chart";

type Connected = Extract<AnalyticsOverview, { connection: "connected" }>;

const number = new Intl.NumberFormat("vi-VN");
const percent = new Intl.NumberFormat("vi-VN", { style: "percent", maximumFractionDigits: 1 });
// Tỉ lệ trong nhóm làm tròn số nguyên cho gọn (22,2% hay 22% đều không đổi cách đọc).
const share = new Intl.NumberFormat("vi-VN", { style: "percent", maximumFractionDigits: 0 });
const metricLabels = ["Người truy cập", "Lượt xem trang", "Tỉ lệ thoát", "Thời gian trung bình"] as const;
// Ô màu cạnh tên chỉ số = màu của chỉ số đó trên các biểu đồ (--cms-series-*); hai chỉ số sau không có biểu đồ riêng nên không có ô màu.
const metricKeys = ["visitors", "pageviews", null, null] as const;

function duration(seconds: number | null) {
  if (seconds === null) return "—";
  const minutes = Math.floor(seconds / 60);
  return minutes > 0 ? `${minutes} phút ${seconds % 60} giây` : `${seconds} giây`;
}

// So với khoảng liền trước cùng độ dài (7, 30 hoặc 90 ngày). Chữ dùng màu chữ thường; mũi tên chỉ hướng, không dùng màu trạng thái.
function change(current: number | null, previous: number | null, days: number) {
  if (current === null || previous === null || previous === 0) return "Chưa đủ dữ liệu để so sánh";
  const ratio = (current - previous) / previous;
  return <>{ratio >= 0 ? <ArrowUpRight aria-hidden="true" size={12} /> : <ArrowDownRight aria-hidden="true" size={12} />}{ratio >= 0 ? "+" : "−"}{percent.format(Math.abs(ratio))} so với {days} ngày trước</>;
}

function metrics(totals: AnalyticsTotals, previous: AnalyticsTotals, days: number) {
  return [
    { value: number.format(totals.visitors), note: change(totals.visitors, previous.visitors, days) },
    { value: number.format(totals.pageviews), note: change(totals.pageviews, previous.pageviews, days) },
    { value: totals.bounceRate === null ? "—" : percent.format(totals.bounceRate), note: change(totals.bounceRate, previous.bounceRate, days) },
    { value: duration(totals.averageVisitSeconds), note: change(totals.averageVisitSeconds, previous.averageVisitSeconds, days) },
  ];
}

/** Dải bốn chỉ số theo khoảng đã chọn (mặc định 7 ngày), dùng chung ở Tổng quan và Thống kê truy cập. */
export function AnalyticsMetricTiles({ overview }: { overview: AnalyticsOverview }) {
  const items = overview.connection === "connected"
    ? metrics(overview.totals, overview.previous, overview.periodDays)
    : metricLabels.map(() => ({ value: "—", note: overview.connection === "error" ? "Không lấy được số liệu" : "Chưa kết nối thống kê" }));
  return <section aria-label={`Tóm tắt truy cập ${overview.periodDays} ngày`} className="admin-metric-grid"><div>
    {items.map((item, index) => <div className="admin-metric-card" key={metricLabels[index]}><small>{metricKeys[index] ? <i aria-hidden="true" className={`admin-metric-card__key admin-chart--${metricKeys[index]}`} /> : null}{metricLabels[index]}</small><strong>{item.value}</strong><span className="admin-metric-card__note">{item.note}</span></div>)}
  </div></section>;
}

/** Trang xem nhiều nhất: thanh ngang cùng một màu, độ dài theo số người truy cập. */
export function TopPagesList({ pages, days = 7, titles }: { pages: Connected["topPages"]; days?: number; /** Tên nội dung theo đường dẫn (Backend gửi kèm). */ titles?: Connected["pageTitles"] }) {
  if (!pages.length) return <p className="admin-dashboard__empty">Chưa có lượt xem trang nào trong {days} ngày qua.</p>;
  const max = Math.max(...pages.map((page) => page.visitors));
  return <ol className="admin-bar-list">{pages.map((page) => { const label = analyticsPageLabel(page.path, titles); return <BarRow fraction={page.visitors / max} key={page.path} title={`${page.path}: ${number.format(page.visitors)} người truy cập`} value={number.format(page.visitors)}>{label}{label !== page.path ? <span className="admin-text-muted ml-2 text-xs">{page.path}</span> : null}</BarRow>; })}</ol>;
}

/** Một hàng của danh sách thanh ngang: nhãn, số, thanh độ dài theo `fraction` (0–1). Rê chuột hoặc Tab vào thì hàng sáng lên và thanh đậm hơn; `title` đọc đủ nhãn dài bị cắt. */
export function BarRow({ children, fraction, title, value }: { children: ReactNode; fraction: number; title: string; value: string }) {
  return <li className="admin-bar-row" tabIndex={0} title={title}>
    <span className="admin-bar-row__text"><span className="admin-bar-row__label">{children}</span><span className="admin-bar-row__value">{value}</span></span>
    <span aria-hidden="true" className="admin-bar-row__track"><span className="admin-bar-row__fill" style={{ width: `${Math.max(2, Math.round(fraction * 100))}%` }} /></span>
  </li>;
}

/** Danh sách thanh ngang cho một nhóm số liệu (nguồn, quốc gia, thiết bị…), cùng kiểu với Trang xem nhiều nhất. */
export function BreakdownList({ items, label, empty }: { items: AnalyticsBreakdownItem[]; label: (value: string) => string; empty: string }) {
  if (!items.length) return <p className="admin-dashboard__empty">{empty}</p>;
  const max = Math.max(...items.map((item) => item.visitors));
  const total = items.reduce((sum, item) => sum + item.visitors, 0);
  // Số người và tỉ lệ trong nhóm (tổng các mục đang hiện): người xem biết ngay "chiếm bao nhiêu" mà không phải tự cộng.
  return <ol className="admin-bar-list">{items.map((item) => <BarRow fraction={item.visitors / max} key={item.value || "(trống)"} title={`${label(item.value)}${label(item.value) !== item.value && item.value.startsWith("/") ? ` (${item.value})` : ""}: ${number.format(item.visitors)} người truy cập (${share.format(item.visitors / total)})`} value={`${number.format(item.visitors)} · ${share.format(item.visitors / total)}`}>{label(item.value)}</BarRow>)}</ol>;
}

/** Biểu đồ lượt xem theo ngày, hoặc trạng thái chưa kết nối/lỗi. */
export function AnalyticsTrafficPanel({ overview, height }: { overview: AnalyticsOverview; height?: number }) {
  if (overview.connection === "connected") return <TrafficChart daily={overview.daily} height={height} />;
  return <div className="admin-dashboard__analytics-empty">
    <strong>{overview.connection === "error" ? "Không lấy được số liệu truy cập" : "Chưa kết nối công cụ thống kê"}</strong>
    <span>{overview.connection === "error" ? overview.message : `Biểu đồ ${overview.periodDays} ngày sẽ hiển thị khi Umami được cấu hình.`}</span>
    <Link className="admin-link" href="/admin/analytics">Xem hướng dẫn kết nối</Link>
  </div>;
}
