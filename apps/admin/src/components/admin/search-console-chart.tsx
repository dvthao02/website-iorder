"use client";

import React, { useId, useState, type KeyboardEvent, type PointerEvent } from "react";

// Biểu đồ theo dõi của màn Google Search Console: mỗi chỉ số một dải riêng xếp chồng (small multiples), chung trục ngày và chung vạch dò.
// Không vẽ hai thang trên một khung như Google (hai trục dễ đọc nhầm): mỗi dải có thang của chính nó, nên lượt nhấp nhỏ vẫn thấy rõ cạnh lượt hiển thị lớn.
// Rê chuột hoặc Tab vào biểu đồ rồi dùng phím mũi tên: một vạch dò chạy qua mọi dải, khung nổi ghi đủ số của ngày đó. "Xem dạng bảng" có mọi con số.

export type ChartPoint = { key: string; axisLabel: string; fullLabel: string };
export type ChartSeries = {
  key: string;
  label: string;
  /** null = không có giá trị (ví dụ tỉ lệ nhấp ngày không có lượt hiển thị): đường đứt tại đó. */
  values: Array<number | null>;
  format: (value: number) => string;
  /** Thang ngược (vị trí trung bình: số nhỏ là tốt, nằm trên). */
  invert?: boolean;
  /** Giá trị nhỏ nhất của thang (mặc định 0; vị trí bắt đầu từ 1). */
  floor?: number;
  /** Màu số liệu 1–4 (--cms-series-*), cố định theo chỉ số để bật/tắt chỉ số khác không đổi màu dải này. Mặc định theo thứ tự trong danh sách. */
  tone?: 1 | 2 | 3 | 4;
};

const viewWidth = 1000;

/** Số tròn đẹp ≥ giá trị (1; 1,5; 2; 2,5; 3; 4; 5; 6; 8 × 10^n) cho đỉnh thang: đỉnh không cao quá xa giá trị lớn nhất để đường khỏi bẹt. */
export function niceCeil(value: number) {
  if (value <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((candidate) => candidate * power >= value) ?? 10;
  return step * power;
}

function scaleOf(series: ChartSeries) {
  const present = series.values.filter((value): value is number => value !== null);
  const floor = series.floor ?? 0;
  const top = series.invert ? Math.max(floor + 1, Math.ceil(Math.max(floor, ...present))) : niceCeil(Math.max(0, ...present));
  // Thang ngược: hạng tốt nhất (floor) ở trên cùng, hạng kém nhất ở dưới.
  const ratio = (value: number) => series.invert ? (value - floor) / (top - floor) : (value - floor) / (top - floor || 1);
  return { top, floor, ratio };
}

const xOf = (index: number, count: number) => count <= 1 ? viewWidth / 2 : (index / (count - 1)) * viewWidth;

/** Đường SVG; bỏ nét qua các điểm null. `height` là chiều cao khung vẽ (đơn vị viewBox). */
function linePath(values: Array<number | null>, ratio: (value: number) => number, height: number, invert: boolean) {
  let path = "";
  let open = false;
  values.forEach((value, index) => {
    if (value === null) { open = false; return; }
    const y = invert ? ratio(value) * height : height - ratio(value) * height;
    path += `${open ? "L" : "M"}${xOf(index, values.length).toFixed(1)} ${y.toFixed(1)}`;
    open = true;
  });
  return path;
}

/** Vùng tô nhạt dưới đường (chỉ cho thang thường, đoạn liền nhau). */
function areaPath(values: Array<number | null>, ratio: (value: number) => number, height: number) {
  let path = "";
  let start: number | null = null;
  let last = 0;
  const close = () => { if (start !== null) path += `L${xOf(last, values.length).toFixed(1)} ${height}L${xOf(start, values.length).toFixed(1)} ${height}Z`; start = null; };
  values.forEach((value, index) => {
    if (value === null) { close(); return; }
    const x = xOf(index, values.length).toFixed(1);
    const y = (height - ratio(value) * height).toFixed(1);
    path += start === null ? `M${x} ${y}` : `L${x} ${y}`;
    if (start === null) start = index;
    last = index;
  });
  close();
  return path;
}

function Panel({ series, tone, active, height }: { series: ChartSeries; tone: number; active: number | null; height: number }) {
  const { top, floor, ratio } = scaleOf(series);
  const plotHeight = 100;
  const activeValue = active === null ? null : series.values[active];
  const topLabel = series.invert ? series.format(floor) : series.format(top);
  const bottomLabel = series.invert ? series.format(top) : series.format(floor);
  const lone = series.values.length === 1;
  return <div className="admin-gsc-chart__panel" data-series={tone} style={{ height }}>
    <span className="admin-gsc-chart__name">{series.label}</span>
    <div aria-hidden="true" className="admin-gsc-chart__axis"><span>{topLabel}</span><span>{bottomLabel}</span></div>
    <div className="admin-gsc-chart__plot">
      <svg aria-hidden="true" focusable="false" preserveAspectRatio="none" viewBox={`0 0 ${viewWidth} ${plotHeight}`}>
        <line className="admin-gsc-chart__grid" vectorEffect="non-scaling-stroke" x1="0" x2={viewWidth} y1="0" y2="0" />
        <line className="admin-gsc-chart__grid" vectorEffect="non-scaling-stroke" x1="0" x2={viewWidth} y1={plotHeight / 2} y2={plotHeight / 2} />
        <line className="admin-gsc-chart__base" vectorEffect="non-scaling-stroke" x1="0" x2={viewWidth} y1={plotHeight} y2={plotHeight} />
        {series.invert ? null : <path className="admin-gsc-chart__area" d={areaPath(series.values, ratio, plotHeight)} />}
        <path className="admin-gsc-chart__line" d={linePath(series.values, ratio, plotHeight, Boolean(series.invert))} vectorEffect="non-scaling-stroke" />
      </svg>
      {/* Một điểm duy nhất (mới hỏi Google một lần) không thành đường: vẽ chấm. Điểm đang dò cũng là chấm có viền nền. */}
      {[lone && series.values[0] !== null ? 0 : null, activeValue !== null && activeValue !== undefined ? active : null].filter((index): index is number => index !== null).map((index) => {
        const value = series.values[index] as number;
        const y = series.invert ? ratio(value) : 1 - ratio(value);
        return <span aria-hidden="true" className="admin-gsc-chart__dot" key={index} style={{ left: `${(xOf(index, series.values.length) / viewWidth) * 100}%`, top: `${y * 100}%` }} />;
      })}
    </div>
  </div>;
}

/** Các dải chỉ số xếp chồng, chung trục ngang và vạch dò. */
export function SeriesPanels({ points, series, label, panelHeight }: { points: ChartPoint[]; series: ChartSeries[]; label: string; panelHeight?: number }) {
  const [active, setActive] = useState<number | null>(null);
  const tableId = useId();
  const count = points.length;
  const height = panelHeight ?? (series.length > 1 ? 104 : 168);
  const pick = (event: PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / Math.max(1, rect.width)));
    setActive(count <= 1 ? 0 : Math.round(ratio * (count - 1)));
  };
  const keys = (event: KeyboardEvent<HTMLDivElement>) => {
    const current = active ?? count - 1;
    const next = event.key === "ArrowLeft" ? current - 1 : event.key === "ArrowRight" ? current + 1 : event.key === "Home" ? 0 : event.key === "End" ? count - 1 : null;
    if (next === null) { if (event.key === "Escape") setActive(null); return; }
    event.preventDefault();
    setActive(Math.min(count - 1, Math.max(0, next)));
  };
  const left = active === null ? 0 : (xOf(active, count) / viewWidth) * 100;
  const labelStep = Math.max(1, Math.ceil(count / 6));
  const readout = active === null ? "" : `${points[active].fullLabel}: ${series.map((item) => `${item.label} ${item.values[active] === null ? "không có" : item.format(item.values[active] as number)}`).join(", ")}`;

  return <figure className="admin-gsc-chart">
    <div className="admin-gsc-chart__stack">
      {series.map((item, index) => <Panel active={active} height={height} key={item.key} series={item} tone={item.tone ?? (index % 4) + 1} />)}
      <div
        aria-describedby={tableId}
        aria-label={`${label}. Dùng phím mũi tên trái, phải để xem từng ngày.`}
        className="admin-gsc-chart__hit"
        onBlur={() => setActive(null)}
        onKeyDown={keys}
        onPointerDown={pick}
        onPointerLeave={(event) => { if (event.pointerType === "mouse") setActive(null); }}
        onPointerMove={pick}
        role="group"
        tabIndex={0}
      >
        {active !== null ? <>
          <span aria-hidden="true" className="admin-gsc-chart__crosshair" style={{ left: `${left}%` }} />
          <div aria-hidden="true" className="admin-gsc-chart__tip" data-side={left > 55 ? "left" : "right"} style={{ left: `${left}%` }}>
            <small>{points[active].fullLabel}</small>
            {series.map((item, index) => <span data-series={item.tone ?? (index % 4) + 1} key={item.key}><i />
              <strong>{item.values[active] === null ? "—" : item.format(item.values[active] as number)}</strong>{item.label}</span>)}
          </div>
        </> : null}
      </div>
      <span aria-live="polite" className="sr-only">{readout}</span>
    </div>
    <div aria-hidden="true" className="admin-gsc-chart__x">
      {points.map((point, index) => index % labelStep === 0 || index === count - 1 && count > 1 && (count - 1) % labelStep > labelStep / 2
        ? <span data-edge={index === 0 ? "start" : index === count - 1 ? "end" : undefined} key={point.key} style={{ left: `${(xOf(index, count) / viewWidth) * 100}%` }}>{point.axisLabel}</span> : null)}
    </div>
    <details className="admin-gsc-chart__table" id={tableId}>
      <summary>Xem dạng bảng</summary>
      <div className="admin-gsc-chart__scroll">
        <table>
          <thead><tr><th scope="col">Ngày</th>{series.map((item) => <th key={item.key} scope="col">{item.label}</th>)}</tr></thead>
          <tbody>{points.map((point, index) => <tr key={point.key}><th scope="row">{point.fullLabel}</th>{series.map((item) => <td key={item.key}>{item.values[index] === null ? "—" : item.format(item.values[index] as number)}</td>)}</tr>)}</tbody>
        </table>
      </div>
    </details>
  </figure>;
}
