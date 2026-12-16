"use client";

import { Maximize2, Minimize2, X } from "lucide-react";
import { useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useAdminFocusTrap } from "./admin-focus-trap";

const noSubscribe = () => () => undefined;
// Khung vẽ ra cuối .admin-shell (vẫn nhận kiểu chung của CMS) thay vì tại chỗ gọi: đặt trong vùng có lớp xếp chồng riêng
// (ví dụ thanh tiêu đề sticky z-index 20) thì z-index của khung không vượt được thanh trên cùng và phần đầu khung bị che.
// Chờ host phía client rồi mới dựng form một lần trong portal, tránh mất nội dung nhập khi chuyển cây DOM sau hydration.
const shellHost = () => document.querySelector(".admin-shell") ?? document.body;
const noHost = () => null;

export function AdminSidePanel({ children, className = "", closeLabel = "Đóng trình biên tập", footer, isOpen, onClose, label = "Trình biên tập nội dung" }: {
  children: ReactNode;
  className?: string;
  closeLabel?: string;
  footer?: ReactNode;
  isOpen: boolean;
  onClose: () => void;
  label?: string;
}) {
  const panelRef = useRef<HTMLElement>(null);
  const host = useSyncExternalStore(noSubscribe, shellHost, noHost);
  useAdminFocusTrap({ containerRef: panelRef, isOpen: isOpen && Boolean(host), onClose });
  // Mở toàn màn hình khi nội dung dài hoặc cần tập trung; đóng khung thì lần mở sau lại ở cỡ thường.
  const [expanded, setExpanded] = useState(false);
  if (expanded && !isOpen) setExpanded(false);

  if (!isOpen || !host) return null;

  const panel = <div className="admin-side-panel-backdrop" onMouseDown={onClose} role="presentation">
    <aside aria-label={label} aria-modal="true" className={`admin-side-panel ${className} ${expanded ? "admin-side-panel--full" : ""}`.trim()} onMouseDown={(event) => event.stopPropagation()} ref={panelRef} role="dialog" tabIndex={-1}>
      <button aria-label={closeLabel} className="admin-side-panel__close" onClick={onClose} type="button"><X aria-hidden="true" size={20} /></button>
      <button aria-label={expanded ? "Thu về khung bên" : "Mở toàn màn hình"} aria-pressed={expanded} className="admin-side-panel__expand" onClick={() => setExpanded((value) => !value)} title={expanded ? "Thu về khung bên" : "Mở toàn màn hình"} type="button">{expanded ? <Minimize2 aria-hidden="true" size={16} /> : <Maximize2 aria-hidden="true" size={16} />}</button>
      <div className="admin-side-panel__content">{children}</div>
      {footer ? <footer className="admin-side-panel__footer">{footer}</footer> : null}
    </aside>
  </div>;
  return createPortal(panel, host);
}
