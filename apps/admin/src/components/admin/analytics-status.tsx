import { AdminPage } from "@/components/admin/ui/admin-page";
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";

import type { AnalyticsBreakdownItem, AnalyticsDetails, AnalyticsOverview, AnalyticsTotals } from "@iorder/shared/server/analytics/analytics.service";
import type { VisitorVisitsOverview } from "@iorder/shared/server/visits/visits.contract";

import { browserLabel, browserSlots, countryLabel, deviceLabel, deviceSlots, donutSlices, referrerLabel, systemSlots } from "@/lib/analytics-labels";
import { analyticsPageLabel } from "@/lib/analytics-page-label";

import { AnalyticsColumns, AnalyticsDonut } from "./analytics-charts";
import { AnalyticsVisitorsTable } from "./analytics-visitors-table";
import { TrafficChart } from "./traffic-chart";
import { VisitorIpsTable } from "./visitor-ips-table";
import { AdminCard } from "./ui/admin-card";
import { AnalyticsToast } from "./analytics-toast";
import { AdminPageBarActions, AdminPageBarMeta } from "./ui/admin-page-bar";
import { DashboardRangeFilter } from "./dashboard-range-filter";

type Connected = Extract<AnalyticsOverview, { connection: "connected" }>;

const number = new Intl.NumberFormat("vi-VN");
const percent = new Intl.NumberFormat("vi-VN", { style: "percent", maximumFractionDigits: 1 });
// Tỉ lệ trong nhóm làm tròn số nguyên cho gọn (22,2% hay 22% đều không đổi cách đọc).
const share = new Intl.NumberFormat("vi-VN", { style: "percent", maximumFractionDigits: 0 });
const metricLabels = ["Người truy cập", "Lượt xem trang", "Tỉ lệ thoát", "Thời gian trung bình"] as const;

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
    {items.map((item, index) => <div className="admin-metric-card" key={metricLabels[index]}><small>{metricLabels[index]}</small><strong>{item.value}</strong><span className="admin-metric-card__note">{item.note}</span></div>)}
  </div></section>;
}

/** Trang xem nhiều nhất: thanh ngang cùng một màu, độ dài theo số người truy cập. */
export function TopPagesList({ pages, days = 7 }: { pages: Connected["topPages"]; days?: number }) {
  if (!pages.length) return <p className="admin-dashboard__empty">Chưa có lượt xem trang nào trong {days} ngày qua.</p>;
  const max = Math.max(...pages.map((page) => page.visitors));
  return <ol className="admin-bar-list">{pages.map((page) => { const label = analyticsPageLabel(page.path); return <BarRow fraction={page.visitors / max} key={page.path} title={`${page.path}: ${number.format(page.visitors)} người truy cập`} value={number.format(page.visitors)}>{label}{label !== page.path ? <span className="admin-text-muted ml-2 text-xs">{page.path}</span> : null}</BarRow>; })}</ol>;
}

/** Một hàng của danh sách thanh ngang: nhãn, số, thanh độ dài theo `fraction` (0–1). Rê chuột hoặc Tab vào thì hàng sáng lên và thanh đậm hơn; `title` đọc đủ nhãn dài bị cắt. */
function BarRow({ children, fraction, title, value }: { children: ReactNode; fraction: number; title: string; value: string }) {
  return <li className="admin-bar-row" tabIndex={0} title={title}>
    <span className="admin-bar-row__text"><span className="admin-bar-row__label">{children}</span><span className="admin-bar-row__value">{value}</span></span>
    <span aria-hidden="true" className="admin-bar-row__track"><span className="admin-bar-row__fill" style={{ width: `${Math.max(2, Math.round(fraction * 100))}%` }} /></span>
  </li>;
}

/** Danh sách thanh ngang cho một nhóm số liệu (nguồn, quốc gia, thiết bị…), cùng kiểu với Trang xem nhiều nhất. */
function BreakdownList({ items, label, empty }: { items: AnalyticsBreakdownItem[]; label: (value: string) => string; empty: string }) {
  if (!items.length) return <p className="admin-dashboard__empty">{empty}</p>;
  const max = Math.max(...items.map((item) => item.visitors));
  const total = items.reduce((sum, item) => sum + item.visitors, 0);
  // Số người và tỉ lệ trong nhóm (tổng các mục đang hiện): người xem biết ngay "chiếm bao nhiêu" mà không phải tự cộng.
  return <ol className="admin-bar-list">{items.map((item) => <BarRow fraction={item.visitors / max} key={item.value || "(trống)"} title={`${label(item.value)}: ${number.format(item.visitors)} người truy cập (${share.format(item.visitors / total)})`} value={`${number.format(item.visitors)} · ${share.format(item.visitors / total)}`}>{label(item.value)}</BarRow>)}</ol>;
}

const asIs = (value: string) => value || "Không xác định";

const unavailableLabels = { referrers: "nguồn truy cập", countries: "quốc gia", cities: "thành phố", devices: "thiết bị", browsers: "trình duyệt", systems: "hệ điều hành", recentVisitors: "người truy cập gần đây", hourly: "giờ truy cập" } as const;
const weekdayNames = ["Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ nhật"];
const weekdayShort = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const hourNames = Array.from({ length: 24 }, (_, hour) => `${hour}h–${hour}h59`);
const hourShort = Array.from({ length: 24 }, (_, hour) => `${hour}h`);

/** Mốc cao nhất của một chuỗi: "13h–13h59 (115 lượt, 18%)"; null khi chưa có lượt nào. */
function peakText(values: number[], names: string[]) {
  const total = values.reduce((sum, value) => sum + value, 0);
  if (!total) return null;
  const peak = values.indexOf(Math.max(...values));
  return `${names[peak]}: ${number.format(values[peak])} lượt (${share.format(values[peak] / total)})`;
}

/** Người truy cập đến từ đâu, dùng gì, vào lúc nào và ai vừa vào: biểu đồ giờ/thứ, các nhóm số liệu, biểu đồ tròn và bảng người truy cập gần đây (Umami không có địa chỉ IP). */
export function AnalyticsDetailsSection({ details }: { details: AnalyticsDetails }) {
  if (details.connection !== "connected") return details.connection === "error" ? <AnalyticsToast message={details.message} tone="error" /> : null;
  const noData = `Chưa có dữ liệu trong ${details.periodDays} ngày qua.`;
  // Số liệu Umami không trả được: ô hiện trạng thái trống bình thường, còn lời giải thích nổi lên thành toast một lần (không có khung cảnh báo trong trang).
  const unavailable = <p className="admin-dashboard__empty">Chưa có số liệu.</p>;
  const unavailableNames = details.unavailable.map((key) => unavailableLabels[key]);
  const bars = [
    { key: "referrers", title: "Nguồn truy cập", note: "Trang hoặc ứng dụng khách đi từ đó đến", items: details.referrers, label: referrerLabel },
    { key: "countries", title: "Quốc gia", items: details.countries, label: countryLabel },
    { key: "cities", title: "Thành phố", note: "Chỉ có khi nhà mạng cho biết vị trí chi tiết", items: details.cities, label: asIs },
  ] as const;
  const donuts = [
    { key: "devices", title: "Thiết bị", items: details.devices, label: deviceLabel, slots: deviceSlots },
    { key: "systems", title: "Hệ điều hành", items: details.systems, label: asIs, slots: systemSlots },
    { key: "browsers", title: "Trình duyệt", items: details.browsers, label: browserLabel, slots: browserSlots },
  ] as const;
  const hourlyPeak = peakText(details.hourly, hourNames);
  const weekdayPeak = peakText(details.weekdays, weekdayNames);
  return <>
    {unavailableNames.length ? <AnalyticsToast message={`Công cụ thống kê chưa trả được: ${unavailableNames.join(", ")}.`} /> : null}
    <section aria-label="Thời điểm truy cập" className="admin-analytics-time">
      <AdminCard><header><div><h2>Giờ truy cập trong ngày</h2><p>{hourlyPeak ? `Cao điểm ${hourlyPeak}` : "Lượt xem trang cộng dồn theo giờ Việt Nam"}</p></div></header>
        {details.unavailable.includes("hourly") ? unavailable : <AnalyticsColumns axisEvery={3} axisLabels={hourShort} label="Lượt xem theo giờ trong ngày" labels={hourNames} rowLabel="Giờ" unit="lượt xem" values={details.hourly} />}
      </AdminCard>
      <AdminCard><header><div><h2>Ngày trong tuần</h2><p>{weekdayPeak ? `Đông nhất ${weekdayPeak}` : "Lượt xem trang cộng dồn theo thứ"}</p></div></header>
        {details.unavailable.includes("hourly") ? unavailable : <AnalyticsColumns axisLabels={weekdayShort} label="Lượt xem theo thứ trong tuần" labels={weekdayNames} rowLabel="Thứ" unit="lượt xem" values={details.weekdays} />}
      </AdminCard>
    </section>
    <section aria-label="Người truy cập đến từ đâu" className="admin-analytics-groups">
      {bars.map((group) => <AdminCard key={group.key}><header><div><h2>{group.title}</h2>{"note" in group ? <p>{group.note}</p> : null}</div></header>
        {details.unavailable.includes(group.key) ? unavailable : <BreakdownList empty={noData} items={group.items} label={group.label} />}
      </AdminCard>)}
    </section>
    <section aria-label="Người truy cập dùng thiết bị nào" className="admin-analytics-groups admin-viz">
      {donuts.map((group) => {
        const slices = donutSlices(group.items, group.label, group.slots);
        const total = slices.reduce((sum, slice) => sum + slice.value, 0);
        return <AdminCard key={group.key}><header><div><h2>{group.title}</h2></div></header>
          {details.unavailable.includes(group.key) ? unavailable : total ? <AnalyticsDonut label={group.title} slices={slices} total={total} unit="người truy cập" /> : <p className="admin-dashboard__empty">{noData}</p>}
        </AdminCard>;
      })}
    </section>
    <AdminCard>
      <header><div><h2>Người truy cập gần đây</h2><p>Mỗi dòng là một phiên truy cập theo Umami (không có IP: Umami chỉ giữ vị trí, thiết bị và trình duyệt). Địa chỉ IP xem ở bảng bên dưới. “Số lần vào” là số lần khách mở website (hai lần cách nhau trên 30 phút tính là hai lần), “Số trang xem” là tổng số trang đã mở trong các lần đó.</p></div></header>
      {details.unavailable.includes("recentVisitors") ? unavailable : <AnalyticsVisitorsTable visitors={details.recentVisitors} />}
    </AdminCard>
  </>;
}

/** Địa chỉ IP khách truy cập, do website tự ghi (không qua Umami). Chỉ hiện với người có quyền xem thông tin hệ thống. */
export function VisitorIpsSection({ overview }: { overview: VisitorVisitsOverview }) {
  const shown = overview.visits.length < overview.totalVisits ? `bảng hiện ${overview.visits.length} lượt mới nhất.` : "bảng hiện toàn bộ lượt.";
  return <AdminCard>
    <header><div><h2>Địa chỉ IP truy cập</h2><p>{number.format(overview.uniqueIps)} IP khác nhau, {number.format(overview.totalVisits)} lượt trong {overview.retentionDays} ngày gần nhất (IP tự xóa sau {overview.retentionDays} ngày). Mỗi dòng là một lần vào website: “Số trang xem” là số trang mở trong lần đó. Một IP có thể là nhiều người dùng chung mạng (văn phòng, 4G); {shown}</p></div></header>
    <VisitorIpsTable visits={overview.visits} />
  </AdminCard>;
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

/** Trang "Thống kê truy cập": cùng dải chỉ số và biểu đồ với Tổng quan. */
export function AnalyticsStatus({ overview, details, visits }: { overview: AnalyticsOverview; details?: AnalyticsDetails; visits?: VisitorVisitsOverview | null }) {
  return <AdminPage>
    <h1 className="sr-only">Thống kê truy cập</h1>
    <AdminPageBarMeta>{overview.periodDays} ngày gần nhất, so với {overview.periodDays} ngày liền trước</AdminPageBarMeta>
    <AdminPageBarActions>
      <DashboardRangeFilter basePath="/admin/analytics" value={overview.periodDays} />
    </AdminPageBarActions>
    <AnalyticsMetricTiles overview={overview} />
    {overview.connection === "connected" ? <section aria-label="Dữ liệu truy cập" className="admin-analytics-main">
      <AdminCard><header><h2>Lượt xem trang theo ngày</h2></header><AnalyticsTrafficPanel height={240} overview={overview} /></AdminCard>
      <AdminCard><header><h2>Trang xem nhiều nhất</h2></header><TopPagesList pages={overview.topPages} /></AdminCard>
    </section> : <AdminCard>
      <header><div><h2>{overview.connection === "error" ? "Kết nối Umami đang lỗi" : "Kết nối Umami"}</h2><p>Số liệu đo bằng Umami tự host, không dùng cookie, tính theo giờ Việt Nam.</p></div></header>
      {overview.connection === "error" ? <AnalyticsToast message={overview.message} tone="error" /> : null}
      <ol className="m-0 grid gap-1.5 pl-5 text-[13px]">
        <li>Chạy dịch vụ <code>umami</code> (Compose production đã có; local: <code>docker compose --profile analytics up -d</code>).</li>
        <li>Đăng nhập giao diện Umami, đổi mật khẩu mặc định, thêm website và tạo API key.</li>
        <li>Điền <code>UMAMI_WEBSITE_ID</code>, <code>UMAMI_API_KEY</code> vào cấu hình môi trường rồi khởi động lại Backend và website.</li>
      </ol>
    </AdminCard>}
    {overview.connection === "connected" && details ? <AnalyticsDetailsSection details={details} /> : null}
    {overview.connection === "connected" && visits ? <VisitorIpsSection overview={visits} /> : null}
  </AdminPage>;
}
