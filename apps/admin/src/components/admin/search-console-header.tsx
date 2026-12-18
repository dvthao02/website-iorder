"use client";

import { CalendarDays, Check, ChevronDown, CircleCheck, ExternalLink, RefreshCw } from "lucide-react";
import React, { type ReactNode } from "react";

import { searchConsoleRangeDays, type SearchConsoleRangeDays } from "@iorder/shared/server/search-console/search-console.contract";

import { AdminButton } from "./ui/admin-button";
import { AdminPageBarActions, AdminPageBarMeta } from "./ui/admin-page-bar";
import { AdminPopover } from "./ui/admin-popover";

// Đầu màn Google Search Console nằm luôn trên thanh trên cùng của CMS: chữ G đứng trước tên màn, ô khoảng thời gian (áp cho mọi số liệu
// bên dưới) ở bên phải thanh. Đã nối thì đầu nội dung là dải trạng thái kết nối: website, tài khoản Google, sơ đồ trang, lần đồng bộ gần nhất và nút đồng bộ lại.

export const rangeLabels: Record<SearchConsoleRangeDays, string> = { 7: "7 ngày", 28: "28 ngày", 90: "3 tháng", 180: "6 tháng", 365: "12 tháng" };

const syncParts = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Ho_Chi_Minh" });
/** "17/12/2026 10:32" (ngày trước giờ, như cách đọc quen). */
const syncTime = (value: string) => { const part = Object.fromEntries(syncParts.formatToParts(new Date(value)).map((item) => [item.type, item.value])); return `${part.day}/${part.month}/${part.year} ${part.hour}:${part.minute}`; };
const dayMonth = (value: string) => value.slice(8, 10) + "/" + value.slice(5, 7);
const dayMonthYear = (value: string) => value.split("-").reverse().join("/");

/** Chữ G nhiều màu của Google: nhận diện dịch vụ được nối, không phải thương hiệu của CMS. */
export function GoogleMark({ size = 28 }: { size?: number }) {
  return <svg aria-hidden="true" focusable="false" height={size} viewBox="0 0 48 48" width={size}>
    <path d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" fill="#EA4335" />
    <path d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" fill="#4285F4" />
    <path d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" fill="#FBBC05" />
    <path d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" fill="#34A853" />
  </svg>;
}

/** Tên màn đã hiện trên thanh trên cùng (thanh vị trí) nên h1 chỉ dành cho trình đọc màn hình; chữ G và ô khoảng thời gian đưa lên thanh đó. */
export function SearchConsolePageHeader({ actions }: { actions?: ReactNode }) {
  return <>
    <h1 className="sr-only">Google Search Console</h1>
    <AdminPageBarMeta><span className="admin-gsc-mark"><GoogleMark size={20} /></span></AdminPageBarMeta>
    {actions ? <AdminPageBarActions>{actions}</AdminPageBarActions> : null}
  </>;
}

/** Chọn khoảng thời gian: nút ghi khoảng và ngày cụ thể, mở ra danh sách khoảng có dấu tích ở khoảng đang chọn. */
export function SearchConsoleRangeMenu({ days, period, disabled = false, onChange }: { days: SearchConsoleRangeDays; period?: { startDate: string; endDate: string }; disabled?: boolean; onChange: (days: SearchConsoleRangeDays) => void }) {
  const dates = period ? ` (${dayMonth(period.startDate)} – ${dayMonthYear(period.endDate)})` : "";
  return <AdminPopover className="admin-gsc-range" label={`Khoảng thời gian: ${rangeLabels[days]} qua${dates}`} trigger={<span aria-disabled={disabled || undefined} className="admin-gsc-range__trigger"><CalendarDays aria-hidden="true" size={16} /><span>{rangeLabels[days]} qua<span className="admin-gsc-range__dates">{dates}</span></span><ChevronDown aria-hidden="true" className="admin-gsc-range__chevron" size={16} /></span>}>
    <div className="admin-header-popover admin-gsc-range__menu" role="group" aria-label="Chọn khoảng thời gian">
      {searchConsoleRangeDays.map((value) => <button aria-pressed={value === days} className="admin-gsc-range__item" disabled={disabled} key={value} onClick={(event) => { event.currentTarget.closest("details")?.removeAttribute("open"); if (value !== days) onChange(value); }} type="button">
        <span>{rangeLabels[value]} qua</span>{value === days ? <Check aria-hidden="true" size={16} strokeWidth={2.5} /> : null}
      </button>)}
      <small className="admin-gsc-range__note">Google cập nhật chậm 2–3 ngày nên khoảng kết thúc trước hôm nay.</small>
    </div>
  </AdminPopover>;
}

export type SearchConsoleConnectionInfo = { website: string | null; email: string | null; sitemap: string | null };

/** Dải "Đã kết nối": các mục phân cách bằng vạch mảnh, xuống dòng gọn trên màn hẹp. */
export function SearchConsoleConnectionStrip({ connection, syncedAt, syncing = false, onSync, manage }: { connection: SearchConsoleConnectionInfo; syncedAt?: string | null; syncing?: boolean; onSync?: () => void; /** Nút "Quản lý kết nối" (thông tin kết nối, ngắt kết nối, khóa). */ manage?: ReactNode }) {
  const host = connection.website ? connection.website.replace(/^https?:\/\//, "").replace(/\/$/, "") : null;
  return <section aria-label="Trạng thái kết nối" className="admin-gsc-strip">
    <div className="admin-gsc-strip__info">
    <strong className="admin-gsc-strip__status"><CircleCheck aria-hidden="true" size={18} />Đã kết nối Google Search Console</strong>
    <dl>
      {host && connection.website ? <div><dt>Website:</dt><dd><a className="admin-link" href={connection.website} rel="noreferrer" target="_blank">{host}<ExternalLink aria-hidden="true" size={12} /></a></dd></div> : null}
      {connection.email ? <div><dt>Tài khoản:</dt><dd>{connection.email}</dd></div> : null}
      {connection.sitemap ? <div><dt>Sitemap:</dt><dd><a className="admin-link" href={connection.sitemap} rel="noreferrer" target="_blank">{connection.sitemap}<ExternalLink aria-hidden="true" size={12} /></a></dd></div> : null}
      {syncedAt ? <div><dt>Đồng bộ gần nhất:</dt><dd><time dateTime={syncedAt}>{syncTime(syncedAt)}</time></dd></div> : null}
    </dl>
    </div>
    <div className="admin-gsc-strip__actions">
      {onSync ? <AdminButton disabled={syncing} leadingIcon={<RefreshCw aria-hidden="true" className={syncing ? "admin-gsc-strip__spin" : undefined} />} onClick={onSync} size="sm" variant="secondary">{syncing ? "Đang đồng bộ…" : "Đồng bộ lại"}</AdminButton> : null}
      {manage}
    </div>
  </section>;
}
