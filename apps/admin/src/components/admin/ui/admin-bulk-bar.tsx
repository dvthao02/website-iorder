"use client";

import { createContext, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";


const noSubscribe = () => () => undefined;
// Mỗi màn danh sách chỉ có một thanh lọc; màn không có (ví dụ Chuyên mục & Thẻ) thì thanh hiện riêng phía trên bảng khi đang chọn.
const filterBarSlot = () => document.querySelector<HTMLElement>(".admin-filter-bar__bulk-actions");
const noSlot = () => null;

/** Số dòng đang chọn, để nút thao tác chỉ ghi số khi thao tác áp dụng cho một phần các dòng (ví dụ "Khôi phục (2)"). */
export const AdminBulkCount = createContext(0);

/**
 * Thanh chọn nhiều dòng, chỉ hiện khi đã chọn: "[5 đã chọn ×] · thao tác". Nằm trong thanh lọc thì thay chỗ ô tìm kiếm và
 * bộ lọc cho tới khi bỏ chọn (đổi bộ lọc vốn bỏ chọn), để hàng không xuống dòng và thao tác nằm ngay trên bảng.
 */
export function AdminBulkBar({ count, children, onClear }: { count: number; children: ReactNode; onClear: () => void }) {
  const slot = useSyncExternalStore(noSubscribe, filterBarSlot, noSlot);
  if (count === 0) return null;
  const bar = <div aria-label="Thao tác với các dòng đã chọn" className={slot ? "admin-bulk-bar admin-bulk-bar--inline" : "admin-bulk-bar"} role="region">
    <span aria-live="polite" className="admin-bulk-bar__count"><strong>{count}</strong> đã chọn<button aria-label="Bỏ chọn tất cả" className="admin-bulk-bar__clear" onClick={onClear} title="Bỏ chọn tất cả" type="button"><X aria-hidden="true" size={14} /></button></span>
    <div className="admin-bulk-bar__actions"><AdminBulkCount.Provider value={count}>{children}</AdminBulkCount.Provider></div>
  </div>;
  return slot ? createPortal(bar, slot) : bar;
}
