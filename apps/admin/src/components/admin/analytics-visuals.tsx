"use client";

import { useState } from "react";

import type { AnalyticsBreakdownItem } from "@iorder/shared/server/analytics/analytics.contract";
import { heatmapPeak } from "@iorder/shared/server/analytics/analytics-report";

import { numberFormat, shareFormat } from "@/lib/analytics-format";
import { browserLabel, browserSlots, deviceLabel, deviceSlots, donutSlices, systemSlots } from "@/lib/analytics-labels";

import { AnalyticsDonut } from "./analytics-charts";
import { useChartTip } from "./chart-tip";
import { AdminFilterTabs } from "./ui/admin-filter-tabs";

type DeviceTab = "devices" | "systems" | "browsers";
const asIs = (value: string) => value || "Không xác định";

/** Thiết bị, hệ điều hành và trình duyệt gộp một thẻ có tab (mỗi tab một biểu đồ tròn, tối đa 6 phần, phần nhỏ gộp "Khác"). */
export function AnalyticsDeviceCard({ devices, systems, browsers, unavailable, empty }: { devices: AnalyticsBreakdownItem[]; systems: AnalyticsBreakdownItem[]; browsers: AnalyticsBreakdownItem[]; unavailable: string[]; empty: string }) {
  const [tab, setTab] = useState<DeviceTab>("devices");
  const groups = {
    devices: { title: "Thiết bị", items: devices, label: deviceLabel, slots: deviceSlots },
    systems: { title: "Hệ điều hành", items: systems, label: asIs, slots: systemSlots },
    browsers: { title: "Trình duyệt", items: browsers, label: browserLabel, slots: browserSlots },
  } as const;
  const group = groups[tab];
  const slices = donutSlices(group.items, group.label, group.slots);
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  return <div className="admin-viz">
    <AdminFilterTabs ariaLabel="Nhóm thiết bị" items={(Object.keys(groups) as DeviceTab[]).map((key) => ({ label: groups[key].title, value: key }))} onValueChange={setTab} value={tab} />
    <div className="admin-analytics-tabbody">
      {unavailable.includes(tab) ? <p className="admin-dashboard__empty">Công cụ thống kê chưa trả được số liệu này.</p>
        : total ? <AnalyticsDonut key={tab} label={group.title} slices={slices} total={total} unit="người truy cập" />
        : <p className="admin-dashboard__empty">{empty}</p>}
    </div>
  </div>;
}

const weekdayNames = ["Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ nhật"];
const weekdayShort = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

/** Biểu đồ nhiệt lượt xem theo thứ (hàng) và giờ Việt Nam (cột): ô đậm hơn là nhiều lượt hơn; ô trống (không có lượt) dùng màu nền. */
export function AnalyticsHeatmap({ grid, days }: { grid: number[][]; days: number }) {
  const { bind, node, hide } = useChartTip();
  const max = Math.max(1, ...grid.flat());
  const peak = heatmapPeak(grid);
  return <div className="admin-heatmap" onMouseLeave={hide}>
    {peak ? <p className="admin-analytics-caption">Cao điểm: {weekdayNames[peak.weekday]} lúc {peak.hour}h–{peak.hour}h59 ({numberFormat.format(peak.value)} lượt, {shareFormat.format(peak.value / peak.total)} tổng) · tính trên {days} ngày gần nhất của khoảng đã chọn</p> : null}
    <div className="admin-heatmap__scroll">
      <div className="admin-heatmap__grid" role="img" aria-label="Biểu đồ nhiệt lượt xem trang theo thứ trong tuần và giờ trong ngày">
        <div aria-hidden="true" className="admin-heatmap__line"><span />{Array.from({ length: 24 }, (_, hour) => <span className="admin-heatmap__hour" key={hour}>{hour % 3 === 0 ? hour : ""}</span>)}</div>
        {grid.map((row, weekday) => <div className="admin-heatmap__line" key={weekday}>
          <span aria-hidden="true" className="admin-heatmap__day">{weekdayShort[weekday]}</span>
          {row.map((value, hour) => <span
            aria-hidden="true"
            className="admin-heatmap__cell"
            key={hour}
            style={{ background: value > 0 ? `color-mix(in srgb, var(--cms-series-1) ${Math.round(14 + 86 * (value / max))}%, var(--cms-card))` : undefined }}
            {...bind(`${weekdayNames[weekday]}, ${hour}h–${hour}h59`, `${numberFormat.format(value)} lượt xem`)}
          />)}
        </div>)}
      </div>
    </div>
    <div aria-hidden="true" className="admin-heatmap__legend"><span>Ít</span><i /><span>Nhiều</span></div>
    {node}
  </div>;
}
