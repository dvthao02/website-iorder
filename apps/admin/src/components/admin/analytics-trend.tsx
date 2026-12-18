"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";

import { analyticsUnits, type AnalyticsUnit } from "@iorder/shared/server/analytics/analytics-query";
import type { TrendPoint } from "@iorder/shared/server/analytics/analytics-report";

import { numberFormat, trendAxisLabel, trendFullLabel } from "@/lib/analytics-format";

import { useChartTip } from "./chart-tip";
import { useAdminToast } from "./ui/admin-feedback";

const unitLabels: Record<AnalyticsUnit, string> = { day: "Ngày", week: "Tuần", month: "Tháng" };
type Metric = "pageviews" | "visitors";
const metricLabels: Record<Metric, string> = { pageviews: "Lượt xem trang", visitors: "Người truy cập" };

/**
 * Xu hướng theo ngày/tuần/tháng: cột theo chỉ số đang chọn, rê chuột hoặc Tab thì hiện số của cả hai chỉ số. Độ chi tiết nằm trong URL (?unit=).
 * Tuần/tháng cộng số theo ngày nên "Người truy cập" là tổng người truy cập từng ngày (một người quay lại hai ngày tính hai lần): có ghi chú dưới biểu đồ.
 */
export function AnalyticsTrend({ points, unit, height = 220 }: { points: TrendPoint[]; unit: AnalyticsUnit; height?: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const current = useSearchParams();
  const [pending, startTransition] = useTransition();
  const [metric, setMetric] = useState<Metric>("pageviews");
  const [active, setActive] = useState<number | null>(null);
  const toast = useAdminToast();
  const { bind, node, hide } = useChartTip();
  const max = Math.max(1, ...points.map((point) => point[metric]));
  const labelStep = Math.max(1, Math.ceil(points.length / 8));
  const changeUnit = (next: AnalyticsUnit) => {
    const params = new URLSearchParams(current.toString());
    params.set("unit", next);
    startTransition(() => router.push(`${pathname}?${params}`, { scroll: false }));
  };
  const describe = (point: TrendPoint) => `${numberFormat.format(point.pageviews)} lượt xem · ${numberFormat.format(point.visitors)} người truy cập`;

  return <div aria-busy={pending} className={`admin-trend admin-trend--${metric}`}>
    <div className="admin-trend__controls">
      <div aria-label="Chỉ số hiển thị" className="admin-range-filter" role="group">
        {(Object.keys(metricLabels) as Metric[]).map((key) => <button aria-pressed={metric === key} className="admin-range-filter__item" key={key} onClick={() => setMetric(key)} type="button">{metricLabels[key]}</button>)}
      </div>
      <div aria-label="Độ chi tiết" className="admin-range-filter" role="group">
        {analyticsUnits.map((key) => <button aria-pressed={unit === key} className="admin-range-filter__item" key={key} onClick={() => changeUnit(key)} type="button">{unitLabels[key]}</button>)}
      </div>
    </div>
    <figure className="admin-trend__figure">
      <div className="admin-trend__plot" style={{ height }}>
        <span aria-hidden="true" className="admin-trend__max">{numberFormat.format(max)}</span>
        <div className="admin-trend__bars" onMouseLeave={() => { setActive(null); hide(); }}>
          {points.map((point, index) => {
            const title = trendFullLabel(point.date, point.last, unit);
            const tip = bind(title, describe(point));
            return <button
              aria-label={`${title}: ${describe(point)}`}
              className="admin-trend__bar"
              key={point.date}
              onBlur={() => { setActive(null); tip.onBlur(); }}
              onClick={() => toast.show(`${title}: ${describe(point)}.`, "info")}
              onFocus={(event) => { setActive(index); tip.onFocus(event); }}
              onMouseEnter={() => setActive(index)}
              onMouseLeave={tip.onMouseLeave}
              onMouseMove={tip.onMouseMove}
              type="button"
            ><span style={{ height: point[metric] > 0 ? `max(${(point[metric] / max) * 100}%, 2px)` : 0, opacity: active === null || active === index ? 1 : 0.55 }} /></button>;
          })}
        </div>
      </div>
      <div aria-hidden="true" className="admin-trend__axis">{points.map((point, index) => <span key={point.date}>{index % labelStep === 0 ? <span>{trendAxisLabel(point.date, unit)}</span> : null}</span>)}</div>
      {unit !== "day" ? <figcaption className="admin-analytics-caption">Tuần bắt đầu từ thứ Hai; “người truy cập” là tổng người truy cập từng ngày trong {unit === "week" ? "tuần" : "tháng"}, nên một người quay lại nhiều ngày được tính nhiều lần.</figcaption> : null}
      <details className="admin-analytics-details">
        <summary>Xem dạng bảng</summary>
        <table>
          <caption className="sr-only">Lượt xem và người truy cập theo {unitLabels[unit].toLowerCase()}</caption>
          <thead><tr><th>{unitLabels[unit]}</th><th>Lượt xem</th><th>Người truy cập</th></tr></thead>
          <tbody>{points.map((point) => <tr key={point.date}><td>{trendFullLabel(point.date, point.last, unit)}</td><td>{numberFormat.format(point.pageviews)}</td><td>{numberFormat.format(point.visitors)}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
    {node}
  </div>;
}
