"use client";

import { ChartColumn } from "lucide-react";

import { smartQrDeviceLabels, smartQrPublicPath, smartQrSystemLabels, type SmartQr, type SmartQrDevice, type SmartQrStats as Stats, type SmartQrSystem } from "@iorder/shared/server/smart-qr/smart-qr.contract";
import { computeDelta, numberFormat, shareFormat, trendAxisLabel, trendFullLabel } from "@/lib/analytics-format";
import { donutSlices } from "@/lib/analytics-labels";

import { AnalyticsColumns, AnalyticsDonut } from "./analytics-charts";
import { DashboardRangeFilter } from "./dashboard-range-filter";
import { smartQrCrumbs, smartQrListHref, smartQrStatsHref, SmartQrTabs } from "./smart-qr-tabs";
import { AdminCard, AdminCardTitle } from "./ui/admin-card";
import { AdminDetailPanel } from "./ui/admin-detail-panel";
import { AdminEmptyState } from "./ui/admin-empty-state";

// Mỗi hệ điều hành và loại thiết bị giữ một màu cố định, không đổi theo thứ hạng.
const systemSlots: Record<string, number> = { ios: 1, android: 2, windows: 3, macos: 4, ipados: 5, linux: 6 };
const deviceSlots: Record<string, number> = { phone: 1, desktop: 3, tablet: 4 };
const hours = Array.from({ length: 24 }, (_, hour) => String(hour).padStart(2, "0"));

function Kpis({ code, stats }: { code: SmartQr; stats: Stats }) {
  const delta = computeDelta(stats.total, stats.previous);
  const top = stats.systems[0];
  const items = [
    { label: `${stats.days} ngày qua`, value: numberFormat.format(stats.total), note: delta ? `${delta.text} so với ${stats.days} ngày trước đó` : "Chưa đủ dữ liệu để so sánh" },
    { label: "Trung bình mỗi ngày", value: numberFormat.format(Math.round((stats.total / stats.days) * 10) / 10), note: "Lượt quét" },
    { label: "Nhiều nhất", value: top ? smartQrSystemLabels[top.key] : "—", note: top ? `${shareFormat.format(top.scans / stats.total)} lượt quét` : "Chưa có lượt quét" },
    { label: "Từ khi tạo mã", value: numberFormat.format(code.scans), note: "Lượt quét" },
  ];
  return <section aria-label="Chỉ số chính" className="admin-analytics-kpis admin-smart-qr__kpis">{items.map((item) => <div className="admin-analytics-kpi" key={item.label}><span className="admin-analytics-kpi__label">{item.label}</span><strong>{item.value}</strong><span className="admin-analytics-kpi__note">{item.note}</span></div>)}</section>;
}

function Charts({ stats }: { stats: Stats }) {
  const systems = donutSlices(stats.systems.map((item) => ({ value: item.key, visitors: item.scans })), (key) => smartQrSystemLabels[key as SmartQrSystem], systemSlots);
  const devices = donutSlices(stats.devices.map((item) => ({ value: item.key, visitors: item.scans })), (key) => smartQrDeviceLabels[key as SmartQrDevice], deviceSlots);
  return <>
    <AdminCard><AdminCardTitle hint="Theo giờ Việt Nam. Không tính bot và trình xem trước liên kết.">Lượt quét theo ngày</AdminCardTitle><AnalyticsColumns axisEvery={Math.ceil(stats.days / 7)} axisLabels={stats.daily.map((day) => trendAxisLabel(day.date, "day"))} label="Lượt quét theo ngày" labels={stats.daily.map((day) => trendFullLabel(day.date, day.date, "day"))} rowLabel="Ngày" unit="lượt quét" valueLabel="Lượt quét" values={stats.daily.map((day) => day.scans)} /></AdminCard>
    <div className="admin-analytics-row">
      <AdminCard><AdminCardTitle>Hệ điều hành</AdminCardTitle><AnalyticsDonut centerUnit="lượt" label="Hệ điều hành" slices={systems} total={stats.total} unit="lượt quét" /></AdminCard>
      <AdminCard><AdminCardTitle>Loại thiết bị</AdminCardTitle><AnalyticsDonut centerUnit="lượt" label="Loại thiết bị" slices={devices} total={stats.total} unit="lượt quét" /></AdminCard>
      <AdminCard><AdminCardTitle hint="Cộng mọi ngày trong khoảng đang xem, theo giờ Việt Nam.">Giờ trong ngày</AdminCardTitle><AnalyticsColumns axisEvery={6} axisLabels={hours} label="Lượt quét theo giờ trong ngày" labels={hours.map((hour) => `${hour}:00–${hour}:59`)} rowLabel="Giờ" unit="lượt quét" valueLabel="Lượt quét" values={stats.hourly} /></AdminCard>
    </div>
  </>;
}

export function SmartQrStatsView({ code, stats }: { code: SmartQr; stats: Stats }) {
  return <AdminDetailPanel backHref={smartQrListHref} crumbs={smartQrCrumbs} description={smartQrPublicPath(code.slug)} title={code.name}>
    <SmartQrTabs id={code.id} value="stats" />
    <div className="admin-analytics admin-viz admin-smart-qr__stats">
      <DashboardRangeFilter basePath={smartQrStatsHref(code.id)} value={stats.days} />
      <Kpis code={code} stats={stats} />
      {stats.total ? <Charts stats={stats} /> : <AdminEmptyState description="Số liệu xuất hiện ngay sau lượt quét đầu tiên. Bạn có thể thử bằng camera điện thoại." icon={<ChartColumn aria-hidden="true" size={22} />} title={`Chưa có lượt quét trong ${stats.days} ngày qua`} />}
    </div>
  </AdminDetailPanel>;
}
