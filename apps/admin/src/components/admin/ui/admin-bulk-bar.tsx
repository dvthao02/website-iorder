"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { AdminButton } from "./admin-button";


const noSubscribe = () => () => undefined;
// Mỗi màn danh sách chỉ có một thanh lọc; màn không có (ví dụ Chuyên mục & Thẻ) thì thanh hiện riêng phía trên bảng khi đang chọn.
const filterBarSlot = () => document.querySelector<HTMLElement>(".admin-filter-bar__bulk-actions");
const noSlot = () => null;

/**
 * Thao tác hàng loạt chỉ hiện khi đã chọn dòng: "Đã chọn n · Thao tác · Bỏ chọn", nằm cùng dòng ô tìm kiếm.
 */
export function AdminBulkBar({ count, children, onClear }: { count: number; children: ReactNode; onClear: () => void }) {
  const slot = useSyncExternalStore(noSubscribe, filterBarSlot, noSlot);
  if (count === 0) return null;
  const bar = <div aria-live="polite" className={slot ? "admin-bulk-bar admin-bulk-bar--inline" : "admin-bulk-bar"} role="region" aria-label="Thao tác với các dòng đã chọn">
    <strong>Đã chọn {count}</strong>
    <div className="admin-bulk-bar__actions">{children}</div>
    <AdminButton className="admin-bulk-bar__clear" onClick={onClear} variant="ghost">Bỏ chọn</AdminButton>
  </div>;
  return slot ? createPortal(bar, slot) : bar;
}
