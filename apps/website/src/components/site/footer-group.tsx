"use client";

import { useId, useState, useSyncExternalStore, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

// Một nhóm menu ở chân trang. Từ 768px là cột thường: tiêu đề (có thể là liên kết) và danh sách luôn hiện.
// Dưới 768px thành accordion: nút bấm mở/đóng danh sách. Khi chưa có JavaScript (hoặc đang nạp), danh sách vẫn hiện đủ;
// chỉ sau khi trang chạy trên trình duyệt (`ready`) mới thu gọn, nên liên kết không bao giờ bị ẩn mà không mở lại được.
const subscribe = () => () => {};

export function FooterGroup({ label, heading, children }: { label: string; heading: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const panelId = useId();
  return <div className="site-footer__group" data-open={open ? "" : undefined} data-ready={ready ? "" : undefined}>
    <div className="site-footer__group-head">{heading}</div>
    <button aria-controls={panelId} aria-expanded={open} className="site-footer__toggle" onClick={() => setOpen((value) => !value)} type="button">
      <span>{label}</span>
      <ChevronDown aria-hidden="true" size={18} />
    </button>
    <div className="site-footer__panel" id={panelId}>{children}</div>
  </div>;
}
