import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";

import type { AnalyticsTotals } from "@iorder/shared/server/analytics/analytics.contract";
import { dayStart, vietnamDay, type AnalyticsQuery } from "@iorder/shared/server/analytics/analytics-query";
import type { AnalyticsOverviewData, AnalyticsSourcesData, AnalyticsContentData, AnalyticsVisitorsData } from "@iorder/shared/server/analytics/analytics-report";

import { computeDelta, formatDay, formatDuration, numberFormat, percentFormat } from "@/lib/analytics-format";
import { analyticsPageLabel, type AnalyticsPageTitles } from "@/lib/analytics-page-label";
import { breakdownLabel, referrerLabel } from "@/lib/analytics-labels";

import { AnalyticsBreakdownTable, type BreakdownDataset } from "./analytics-breakdown-table";
import { AnalyticsSessions } from "./analytics-sessions";
import { AnalyticsTrend } from "./analytics-trend";
import { AnalyticsDeviceCard, AnalyticsHeatmap } from "./analytics-visuals";
import { BreakdownList } from "./analytics-status";
import { AdminCard } from "./ui/admin-card";
import { AdminHelpTip } from "./ui/admin-help-tip";

const dayMilliseconds = 86_400_000;
const noData = "Chưa có dữ liệu trong khoảng này.";
const unavailableText = "Công cụ thống kê chưa trả được số liệu này.";

/** Khoảng liền trước cùng độ dài, ghi ở dưới dải chỉ số để người đọc biết đang so với ngày nào. */
function previousRange(query: AnalyticsQuery) {
  const to = vietnamDay(dayStart(query.from) - dayMilliseconds);
  const from = vietnamDay(dayStart(query.from) - query.days * dayMilliseconds);
  return `${formatDay(from)} – ${formatDay(to)}`;
}

type Kpi = { key: string; label: string; hint: ReactNode; value: string; current: number | null; previous: number | null };

function kpis(totals: AnalyticsTotals, previous: AnalyticsTotals): Kpi[] {
  return [
    { key: "visitors", label: "Người truy cập", hint: "Số người khác nhau (Umami đếm theo phiên, không dùng cookie): cùng một người dùng hai thiết bị hoặc xóa dữ liệu trình duyệt có thể được đếm hai lần.", value: numberFormat.format(totals.visitors), current: totals.visitors, previous: previous.visitors },
    { key: "visits", label: "Lượt truy cập", hint: "Mỗi lần khách mở website. Hai lần cách nhau trên 30 phút tính là hai lượt.", value: numberFormat.format(totals.visits), current: totals.visits, previous: previous.visits },
    { key: "pageviews", label: "Lượt xem trang", hint: "Tổng số trang được mở, kể cả khi một người mở lại cùng một trang.", value: numberFormat.format(totals.pageviews), current: totals.pageviews, previous: previous.pageviews },
    { key: "bounce", label: "Tỉ lệ thoát", hint: "Phần trăm lượt truy cập chỉ xem một trang rồi rời đi.", value: totals.bounceRate === null ? "—" : percentFormat.format(totals.bounceRate), current: totals.bounceRate, previous: previous.bounceRate },
    { key: "duration", label: "Thời gian trung bình", hint: "Thời gian trung bình của một lượt truy cập (lượt chỉ xem một trang không đo được thời gian).", value: formatDuration(totals.averageVisitSeconds), current: totals.averageVisitSeconds, previous: previous.averageVisitSeconds },
  ];
}

/** Dải chỉ số chính. So kỳ trước chỉ khi bật; kỳ trước bằng 0 thì ghi "chưa đủ dữ liệu" thay vì hiện phần trăm vô nghĩa. */
export function AnalyticsKpiStrip({ totals, previous, query }: { totals: AnalyticsTotals; previous: AnalyticsTotals; query: AnalyticsQuery }) {
  return <section aria-label="Chỉ số chính" className="admin-analytics-kpis">
    {kpis(totals, previous).map((kpi) => {
      const delta = computeDelta(kpi.current, kpi.previous);
      return <div className="admin-analytics-kpi" key={kpi.key}>
        <span className="admin-analytics-kpi__label">{kpi.label}<AdminHelpTip label={`Giải thích: ${kpi.label}`}>{kpi.hint}</AdminHelpTip></span>
        <strong>{kpi.value}</strong>
        {query.compare ? <span className="admin-analytics-kpi__note">{delta
          ? <>{delta.direction === "up" ? <ArrowUpRight aria-hidden="true" size={12} /> : delta.direction === "down" ? <ArrowDownRight aria-hidden="true" size={12} /> : <Minus aria-hidden="true" size={12} />}{delta.text} so với kỳ trước</>
          : "Chưa đủ dữ liệu để so sánh"}</span> : null}
      </div>;
    })}
    {query.compare ? <p className="admin-analytics-caption admin-analytics-kpis__foot">Kỳ trước: {previousRange(query)} ({query.days} ngày liền trước)</p> : null}
  </section>;
}

function Card({ title, note, action, children, className }: { title: string; note?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return <AdminCard className={className}><header><div><h2>{title}</h2>{note ? <p>{note}</p> : null}</div>{action}</header>{children}</AdminCard>;
}

export function AnalyticsOverviewView({ data, query, unavailable, tabHref, titles }: { data: AnalyticsOverviewData; query: AnalyticsQuery; unavailable: string[]; tabHref: (tab: string) => string; /** Tên nội dung theo đường dẫn (Backend gửi kèm báo cáo). */ titles?: AnalyticsPageTitles }) {
  const empty = data.totals.visitors === 0 && data.totals.pageviews === 0;
  return <>
    <AnalyticsKpiStrip previous={data.previous} query={query} totals={data.totals} />
    {empty ? <p className="admin-analytics-empty" role="status">Đã kết nối Umami nhưng chưa ghi nhận lượt truy cập nào {Object.keys(query.filters).length ? "khớp bộ lọc" : "trong khoảng này"}. Đây là số liệu thật bằng 0, không phải lỗi kết nối.</p> : null}
    <div className="admin-analytics-row">
      <Card className="is-wide" note={query.unit === "day" ? "Lượt xem trang và người truy cập theo ngày" : undefined} title="Xu hướng truy cập"><AnalyticsTrend points={data.trend} unit={query.unit} /></Card>
      <Card action={<Link href={tabHref("content")}>Xem tất cả</Link>} title="Top 5 trang xem nhiều">
        {unavailable.includes("pages") ? <p className="admin-dashboard__empty">{unavailableText}</p> : <BreakdownList empty={noData} items={data.topPages} label={(value) => analyticsPageLabel(value, titles)} />}
      </Card>
    </div>
    <div className="admin-analytics-row">
      <Card action={<Link href={tabHref("sources")}>Xem tất cả</Link>} title="Top 5 nguồn truy cập">
        {unavailable.includes("sources") ? <p className="admin-dashboard__empty">{unavailableText}</p> : <BreakdownList empty={noData} items={data.topSources} label={referrerLabel} />}
      </Card>
      <Card className="is-wide" title="Thiết bị truy cập"><AnalyticsDeviceCard browsers={data.browsers} devices={data.devices} empty={noData} systems={data.systems} unavailable={unavailable} /></Card>
    </div>
  </>;
}

export function AnalyticsSourcesView({ data, unavailable }: { data: AnalyticsSourcesData; unavailable: string[] }) {
  const set = (key: string, label: string, column: string, kind: BreakdownDataset["kind"], items: BreakdownDataset["items"], empty: string, flag: string): BreakdownDataset => ({ key, label, column, kind, items, empty, unavailable: unavailable.includes(flag) });
  const utmEmpty = "Chưa có lượt nào gắn tham số UTM. UTM chỉ xuất hiện khi đường dẫn quảng cáo hoặc email có ?utm_source=…, ?utm_medium=…, ?utm_campaign=….";
  const datasets = [
    set("referrers", "Nguồn giới thiệu", "Nguồn", "referrer", data.referrers, noData, "referrers"),
    set("utm-source", "UTM source", "UTM source", "raw", data.utmSources, utmEmpty, "utmSources"),
    set("utm-medium", "UTM medium", "UTM medium", "raw", data.utmMediums, utmEmpty, "utmMediums"),
    set("utm-campaign", "UTM campaign", "UTM campaign", "raw", data.utmCampaigns, utmEmpty, "utmCampaigns"),
    set("countries", "Quốc gia", "Quốc gia", "country", data.countries, noData, "countries"),
    set("cities", "Thành phố", "Thành phố", "raw", data.cities, "Chưa có dữ liệu thành phố (chỉ có khi nhà mạng cho biết vị trí chi tiết).", "cities"),
  ];
  return <>
    <Card note="Phân loại tự động của Umami theo nguồn vào và tham số UTM" title="Kênh truy cập">
      {unavailable.includes("channels") ? <p className="admin-dashboard__empty">{unavailableText}</p> : <BreakdownList empty={noData} items={data.channels} label={(value) => breakdownLabel("channel", value)} />}
    </Card>
    <Card note="Người truy cập của từng dòng không cộng được thành tổng: một người có thể xuất hiện ở nhiều nguồn" title="Chi tiết nguồn và vị trí"><AnalyticsBreakdownTable datasets={datasets} filename="nguon-truy-cap" title="Nhóm nguồn truy cập" /></Card>
  </>;
}

export function AnalyticsContentView({ data, unavailable, titles }: { data: AnalyticsContentData; unavailable: string[]; titles?: AnalyticsPageTitles }) {
  const datasets: BreakdownDataset[] = [
    { key: "pages", label: "Trang xem nhiều", column: "Trang", kind: "page", items: data.pages, empty: noData, titles },
    { key: "entries", label: "Trang vào", column: "Trang vào", kind: "page", items: data.entries, empty: noData, unavailable: unavailable.includes("entries"), titles },
    { key: "exits", label: "Trang thoát", column: "Trang thoát", kind: "page", items: data.exits, empty: noData, unavailable: unavailable.includes("exits"), titles },
  ];
  return <Card note="Chỉ gồm trang công khai của website. Trang vào là trang đầu tiên của một lượt truy cập, trang thoát là trang cuối." title="Nội dung được xem"><AnalyticsBreakdownTable datasets={datasets} filename="noi-dung" title="Nhóm nội dung" /></Card>;
}

export function AnalyticsVisitorsView({ data, unavailable, search }: { data: AnalyticsVisitorsData; unavailable: string[]; search: string }) {
  return <>
    <Card note="Lượt xem trang theo thứ và giờ Việt Nam, cộng dồn cả khoảng đã chọn" title="Giờ truy cập cao điểm">
      {unavailable.includes("heatmap") ? <p className="admin-dashboard__empty">{unavailableText}</p> : <AnalyticsHeatmap days={data.heatmapDays} grid={data.heatmap} />}
    </Card>
    <Card note="Mỗi dòng là một phiên theo Umami (không có IP); một người có thể có nhiều phiên nên số phiên có thể lớn hơn số người truy cập. Bấm vào dòng để xem hành trình các trang đã xem." title="Khách truy cập"><AnalyticsSessions search={search} sessions={data.sessions} /></Card>
  </>;
}
