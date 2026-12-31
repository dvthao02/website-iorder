"use client";

import { useState } from "react";

import type { DonutSlice } from "@/lib/analytics-labels";

import { useChartTip } from "./chart-tip";
import { useAdminToast } from "./ui/admin-feedback";

const number = new Intl.NumberFormat("vi-VN");
const share = new Intl.NumberFormat("vi-VN", { style: "percent", maximumFractionDigits: 0 });

const slotColor = (slot: number) => slot > 0 ? `var(--viz-${slot})` : "var(--viz-other)";

// Biểu đồ tròn dạng vòng cho nhóm có ít phần (thiết bị, hệ điều hành, trình duyệt): tối đa 6 phần, phần nhỏ đã gộp thành "Khác" ở nơi gọi.
// Mỗi phần cách nhau một khe 2px bằng màu nền thẻ; rê chuột hoặc Tab vào một phần (hoặc dòng chú thích) thì phần đó dày lên, các phần khác mờ nhẹ,
// giữa vòng hiện số của phần đó và có chữ nổi ngay trên con trỏ; bấm hoặc chạm hiện thêm thông báo nổi (toast) cho màn hình cảm ứng.
// Chú thích luôn có tên, số người và tỉ lệ nên không phụ thuộc màu (đáp ứng người mù màu).
const size = 132;
const stroke = 22;
// Chừa lề 4px quanh vòng cho phần đang được chọn dày thêm 4px mà không bị khung SVG cắt mất mép tròn.
const radius = (size - stroke - 8) / 2;
const circumference = 2 * Math.PI * radius;
const gap = 2;

export function AnalyticsDonut({ slices, total, unit, label, centerUnit = "người" }: { slices: DonutSlice[]; total: number; unit: string; label: string; /** Chữ ngắn dưới số ở giữa vòng (lỗ vòng hẹp, chữ dài bị cắt). */ centerUnit?: string }) {
  const [active, setActive] = useState<string | null>(null);
  const toast = useAdminToast();
  const { bind, node, hide } = useChartTip();
  const describe = (slice: DonutSlice) => `${number.format(slice.value)} ${unit} · ${share.format(slice.value / total)}`;
  const announce = (slice: DonutSlice) => toast.show(`${label} · ${slice.label}: ${describe(slice)}.`, "info");
  const current = slices.find((slice) => slice.key === active) ?? null;
  // Mỗi phần bắt đầu ở cuối phần trước: độ lệch là tổng các phần đứng trước (tính trực tiếp, không cộng dồn biến trong lúc dựng).
  const arcs = slices.map((slice, index) => ({ slice, length: (slice.value / total) * circumference, offset: (slices.slice(0, index).reduce((sum, previous) => sum + previous.value, 0) / total) * circumference }));
  const dimmed = (key: string) => active !== null && active !== key;
  const leave = () => { setActive(null); hide(); };
  return <div className="admin-donut" onMouseLeave={leave}>
    <div className="admin-donut__plot">
      <svg aria-label={`${label}: ${slices.map((slice) => `${slice.label} ${share.format(slice.value / total)}`).join(", ")}`} height={size} role="img" style={{ overflow: "visible" }} viewBox={`0 0 ${size} ${size}`} width={size}>
        <g transform={`rotate(-90 ${size / 2} ${size / 2})`}>
          {arcs.map(({ slice, length, offset: start }) => <circle
            className="admin-donut__arc"
            cx={size / 2}
            cy={size / 2}
            fill="none"
            key={slice.key}
            onClick={() => announce(slice)}
            onMouseEnter={() => setActive(slice.key)}
            opacity={dimmed(slice.key) ? 0.65 : 1}
            r={radius}
            stroke={slotColor(slice.slot)}
            strokeDasharray={`${Math.max(0, length - (slices.length > 1 ? gap : 0))} ${circumference}`}
            strokeDashoffset={-start}
            strokeWidth={active === slice.key ? stroke + 4 : stroke}
            {...bind(slice.label, describe(slice))}
          />)}
        </g>
      </svg>
      <div aria-hidden="true" className="admin-donut__center">
        <strong>{number.format(current?.value ?? total)}</strong>
        <span>{current ? share.format(current.value / total) : centerUnit}</span>
      </div>
    </div>
    <ul className="admin-donut__legend">{slices.map((slice) => {
      const tip = bind(slice.label, describe(slice));
      return <li
        className={dimmed(slice.key) ? "admin-donut__item admin-donut__item--dim" : "admin-donut__item"}
        key={slice.key}
        onBlur={() => { setActive(null); tip.onBlur(); }}
        onClick={() => announce(slice)}
        onFocus={(event) => { setActive(slice.key); tip.onFocus(event); }}
        onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); announce(slice); } }}
        onMouseEnter={() => setActive(slice.key)}
        onMouseLeave={tip.onMouseLeave}
        onMouseMove={tip.onMouseMove}
        tabIndex={0}
      >
        <span aria-hidden="true" className="admin-donut__swatch" style={{ background: slotColor(slice.slot) }} />
        <span className="admin-donut__name">{slice.label}</span>
        <span className="admin-donut__value">{number.format(slice.value)} · {share.format(slice.value / total)}</span>
      </li>;
    })}</ul>
    {node}
  </div>;
}

/**
 * Biểu đồ cột một chuỗi cho số liệu theo giờ trong ngày hoặc thứ trong tuần. Cột mảnh, bo 4px đầu cột; rê chuột hoặc Tab thì cột sáng lên (cột khác mờ nhẹ)
 * và có chữ nổi trên con trỏ, bấm hoặc chạm hiện thêm thông báo nổi (toast). Nhãn trục chỉ ghi mỗi `axisEvery` cột cho khỏi đè nhau; bảng bên dưới có đủ số liệu từng cột.
 */
export function AnalyticsColumns({ values, labels, axisLabels, axisEvery = 1, unit, label, rowLabel, valueLabel = "Lượt xem", height = 150 }: { values: number[]; labels: string[]; axisLabels: string[]; axisEvery?: number; unit: string; label: string; /** Tên cột đầu của bảng ở dạng xem bảng ("Giờ", "Thứ"). */ rowLabel: string; /** Tên cột số của bảng. */ valueLabel?: string; height?: number }) {
  const [active, setActive] = useState<number | null>(null);
  const toast = useAdminToast();
  const { bind, node, hide } = useChartTip();
  const max = Math.max(1, ...values);
  const total = values.reduce((sum, value) => sum + value, 0);
  const describe = (value: number) => `${number.format(value)} ${unit}${total > 0 ? ` · ${share.format(value / total)}` : ""}`;
  return <figure className="admin-columns">
    <div className="admin-columns__plot" style={{ height }}>
      <span aria-hidden="true" className="admin-columns__max">{number.format(max)}</span>
      <div className="admin-columns__bars" onMouseLeave={() => { setActive(null); hide(); }}>
        {values.map((value, index) => {
          const tip = bind(labels[index], describe(value));
          return <button
            aria-label={`${labels[index]}: ${number.format(value)} ${unit}`}
            className="admin-columns__bar"
            key={labels[index]}
            onBlur={() => { setActive(null); tip.onBlur(); }}
            onClick={() => toast.show(`${labels[index]}: ${describe(value)}.`, "info")}
            onFocus={(event) => { setActive(index); tip.onFocus(event); }}
            onMouseEnter={() => setActive(index)}
            onMouseLeave={tip.onMouseLeave}
            onMouseMove={tip.onMouseMove}
            type="button"
          >
            <span style={{ height: value > 0 ? `max(${(value / max) * 100}%, 2px)` : 0, opacity: active === null || active === index ? 1 : 0.55 }} />
          </button>;
        })}
      </div>
    </div>
    <div aria-hidden="true" className="admin-columns__axis">{values.map((_, index) => <span key={labels[index]}>{index % axisEvery === 0 ? axisLabels[index] : ""}</span>)}</div>
    <details className="admin-columns__table">
      <summary>Xem dạng bảng</summary>
      <table>
        <caption className="sr-only">{label}</caption>
        <thead><tr><th>{rowLabel}</th><th>{valueLabel}</th></tr></thead>
        <tbody>{values.map((value, index) => <tr key={labels[index]}><td>{labels[index]}</td><td>{number.format(value)}</td></tr>)}</tbody>
      </table>
    </details>
    {node}
  </figure>;
}
