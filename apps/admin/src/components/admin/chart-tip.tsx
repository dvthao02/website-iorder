"use client";

import { useState, type FocusEvent, type MouseEvent } from "react";
import { createPortal } from "react-dom";

type Tip = { x: number; y: number; title: string; detail: string };

/**
 * Chữ nổi khi rê chuột hoặc Tab vào một phần của biểu đồ. Vẽ ra thẳng `document.body` với vị trí cố định theo màn hình (không nằm trong thẻ), nên không bao giờ
 * bị thẻ khác, thanh tiêu đề hay khung cuộn che hoặc cắt; nằm trên con trỏ (sát mép trên màn hình thì xuống dưới) và không vượt ra ngoài hai bên màn hình.
 * Dùng: `const { bind, node } = useChartTip();` rồi rải `{...bind(tiêu đề, chi tiết)}` lên phần tử và đặt `{node}` trong kết quả dựng.
 */
export function useChartTip() {
  const [tip, setTip] = useState<Tip | null>(null);
  const bind = (title: string, detail: string) => ({
    onMouseMove: (event: MouseEvent) => setTip({ x: event.clientX, y: event.clientY, title, detail }),
    onMouseLeave: () => setTip(null),
    onFocus: (event: FocusEvent) => { const rect = event.currentTarget.getBoundingClientRect(); setTip({ x: rect.left + rect.width / 2, y: rect.top, title, detail }); },
    onBlur: () => setTip(null),
  });
  const node = tip ? createPortal(<ChartTip tip={tip} />, document.body) : null;
  return { bind, node, hide: () => setTip(null) };
}

function ChartTip({ tip }: { tip: Tip }) {
  const below = tip.y < 80;
  const left = Math.min(Math.max(tip.x, 100), Math.max(100, window.innerWidth - 100));
  return <div className="admin-chart-tip" role="status" style={{ left, top: tip.y, transform: below ? "translate(-50%, 20px)" : "translate(-50%, calc(-100% - 14px))" }}>
    <strong>{tip.title}</strong>
    <span>{tip.detail}</span>
  </div>;
}
