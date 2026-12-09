"use client";

import { CalendarDays, Check, ChevronDown, ListFilter, RefreshCw, RotateCcw, X } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";

import { analyticsDevices, type AnalyticsQuery } from "@iorder/shared/server/analytics/analytics-query";
import type { AnalyticsFilterOptions } from "@iorder/shared/server/analytics/analytics-report";
import { dashboardRanges } from "@iorder/shared/server/dashboard/dashboard-range";

import { formatDay } from "@/lib/analytics-format";
import { countryLabel, deviceLabel, referrerLabel } from "@/lib/analytics-labels";

import { AdminButton } from "./ui/admin-button";
import { useAdminToast } from "./ui/admin-feedback";
import { AdminInput } from "./ui/admin-input";

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());

function withCurrent(items: Array<{ value: string; visitors: number }>, current: string | undefined) {
  const list = items.filter((item) => item.value);
  return current && !list.some((item) => item.value.toLowerCase() === current.toLowerCase()) ? [{ value: current, visitors: 0 }, ...list] : list;
}

type FilterChip = { key: string; label: string };

/** Bộ lọc đang áp dụng, theo từng loại (tab Nhật ký IP chỉ có quốc gia): đếm trên nút "Bộ lọc" và hiện thành nhãn gỡ được. */
function activeFilterChips(query: AnalyticsQuery, isUmami: boolean): FilterChip[] {
  const { referrer, device, country, path } = query.filters;
  return [
    isUmami && referrer ? { key: "source", label: `Nguồn: ${referrerLabel(referrer)}` } : null,
    isUmami && device ? { key: "device", label: `Thiết bị: ${deviceLabel(device)}` } : null,
    country ? { key: "country", label: `Quốc gia: ${isUmami ? countryLabel(country) : country}` } : null,
    isUmami && path ? { key: "path", label: `Đường dẫn: ${path}` } : null,
  ].filter((chip): chip is FilterChip => chip !== null);
}

/** Khung nổi (danh sách chọn, bộ lọc): đóng khi bấm ra ngoài hoặc nhấn Escape. */
function Popover({ label, trigger, children }: { label: string; trigger: (props: { open: boolean; toggle: () => void; id: string }) => ReactNode; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  return <div className="admin-analytics-pop" ref={root}>
    {trigger({ open, toggle: () => setOpen((value) => !value), id })}
    {open ? <div aria-label={label} className="admin-analytics-pop__panel" id={id} role="dialog">{children(() => setOpen(false))}</div> : null}
  </div>;
}

/**
 * Thanh lọc dùng chung của mọi tab, gọn trên một hàng: ô chọn khoảng thời gian, nút "Bộ lọc" (nguồn, thiết bị, quốc gia, đường dẫn), "So sánh" với kỳ trước,
 * bên phải là khoảng ngày đang xem và nút làm mới. Toàn bộ nằm trong địa chỉ URL (chia sẻ, tải lại và nút Quay lại đều giữ nguyên); đổi bộ lọc thì về trang 1 của bảng.
 * `scope="ip"` (tab Nhật ký IP): chỉ khoảng thời gian và quốc gia áp dụng, vì nhật ký IP do website tự ghi, không có thiết bị/nguồn theo Umami.
 */
export function AnalyticsFilterBar({ query, options, scope }: { query: AnalyticsQuery; options: AnalyticsFilterOptions | null; scope: "umami" | "ip" }) {
  const router = useRouter();
  const pathname = usePathname();
  const current = useSearchParams();
  const toast = useAdminToast();
  const [pending, startTransition] = useTransition();
  const [from, setFrom] = useState(query.from);
  const [to, setTo] = useState(query.to);
  const [path, setPath] = useState(query.filters.path ?? "");
  const [countryCode, setCountryCode] = useState(query.filters.country ?? "");
  const isUmami = scope === "umami";
  const custom = query.preset === null;

  function navigate(change: (params: URLSearchParams) => void) {
    const params = new URLSearchParams(current.toString());
    change(params);
    params.delete("page");
    const text = params.toString();
    startTransition(() => router.push(text ? `${pathname}?${text}` : pathname, { scroll: false }));
  }

  const setRange = (range: number) => navigate((params) => { params.set("range", String(range)); params.delete("from"); params.delete("to"); params.delete("unit"); });
  const startCustom = () => navigate((params) => { params.set("range", "custom"); params.set("from", query.from); params.set("to", query.to); params.delete("unit"); });
  function applyCustom() {
    const limit = today();
    if (!from || !to) return toast.show("Chọn đủ ngày bắt đầu và ngày kết thúc.", "warning");
    if (from > to) return toast.show("Ngày bắt đầu phải trước hoặc cùng ngày kết thúc.", "warning");
    if (to > limit) return toast.show("Ngày kết thúc không được ở tương lai.", "warning");
    if ((Date.parse(to) - Date.parse(from)) / 86_400_000 + 1 > 366) return toast.show("Khoảng tùy chọn tối đa 366 ngày.", "warning");
    navigate((params) => { params.set("range", "custom"); params.set("from", from); params.set("to", to); params.delete("unit"); });
  }
  const setFilter = (key: string, value: string) => navigate((params) => { if (value) params.set(key, value); else params.delete(key); });
  const reset = () => navigate((params) => { for (const key of ["country", "device", "source", "path"]) params.delete(key); setPath(""); setCountryCode(""); });

  const countries = withCurrent(options?.countries ?? [], query.filters.country);
  const referrers = withCurrent(options?.referrers ?? [], query.filters.referrer);

  // Bộ lọc đang áp dụng: đếm trên nút "Bộ lọc" và hiện thành nhãn gỡ được ở hàng dưới.
  const chips = activeFilterChips(query, isUmami);
  const removeChip = (key: string) => { if (key === "path") setPath(""); if (key === "country") setCountryCode(""); setFilter(key, ""); };

  const field = (label: string, control: ReactNode) => <label className="admin-analytics-pop__field"><span>{label}</span>{control}</label>;
  const select = (label: string, key: string, value: string | undefined, all: string, entries: Array<{ value: string; text: string }>) => field(label, <select aria-label={`Lọc theo ${label.toLowerCase()}`} className="admin-input" onChange={(event) => setFilter(key, event.target.value)} value={value ?? ""}>
    <option value="">{all}</option>
    {entries.map((entry) => <option key={entry.value} value={entry.value}>{entry.text}</option>)}
  </select>);

  const rangeLabel = custom ? "Tùy chọn ngày" : `${query.preset} ngày qua`;

  return <section aria-busy={pending} aria-label="Bộ lọc thống kê" className="admin-analytics-filters" data-pending={pending ? "true" : undefined}>
    <Popover label="Khoảng thời gian" trigger={({ open, toggle, id }) => <button aria-controls={open ? id : undefined} aria-expanded={open} aria-haspopup="dialog" className="admin-analytics-filters__button" onClick={toggle} type="button">
      <CalendarDays aria-hidden="true" size={15} />{rangeLabel}<ChevronDown aria-hidden="true" className="admin-analytics-filters__caret" size={14} />
    </button>}>
      {(close) => <ul aria-label="Khoảng thời gian" className="admin-analytics-pop__list" role="listbox">
        {dashboardRanges.map((range) => <li key={range}><button aria-selected={query.preset === range} className="admin-analytics-pop__option" onClick={() => { close(); if (query.preset !== range) setRange(range); }} role="option" type="button">{range} ngày qua{query.preset === range ? <Check aria-hidden="true" size={15} /> : null}</button></li>)}
        <li><button aria-selected={custom} className="admin-analytics-pop__option" onClick={() => { close(); if (!custom) startCustom(); }} role="option" type="button">Tùy chọn ngày…{custom ? <Check aria-hidden="true" size={15} /> : null}</button></li>
      </ul>}
    </Popover>

    <Popover label="Bộ lọc" trigger={({ open, toggle, id }) => <button aria-controls={open ? id : undefined} aria-expanded={open} aria-haspopup="dialog" className={chips.length ? "admin-analytics-filters__button admin-analytics-filters__button--active" : "admin-analytics-filters__button"} onClick={toggle} type="button">
      <ListFilter aria-hidden="true" size={15} />Bộ lọc{chips.length ? <b>{chips.length}</b> : null}<ChevronDown aria-hidden="true" className="admin-analytics-filters__caret" size={14} />
    </button>}>
      {(close) => <>
        <div className="admin-analytics-pop__body">
          {isUmami ? <>
            {select("Nguồn", "source", query.filters.referrer, "Tất cả nguồn", referrers.map((item) => ({ value: item.value, text: referrerLabel(item.value) })))}
            {select("Thiết bị", "device", query.filters.device, "Tất cả thiết bị", analyticsDevices.map((device) => ({ value: device, text: deviceLabel(device) })))}
            {select("Quốc gia", "country", query.filters.country, "Tất cả quốc gia", countries.map((item) => ({ value: item.value, text: countryLabel(item.value) })))}
            {field("Đường dẫn chứa", <AdminInput aria-label="Lọc theo đường dẫn chứa" maxLength={200} onBlur={() => { if (path.trim() !== (query.filters.path ?? "")) setFilter("path", path.trim()); }} onChange={(event) => setPath(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); setFilter("path", path.trim()); } }} placeholder="Ví dụ /news" value={path} />)}
          </> : field("Mã quốc gia", <AdminInput aria-label="Lọc theo mã quốc gia" maxLength={2} onBlur={() => { const code = countryCode.trim().toUpperCase(); if (code === "" || code.length === 2) setFilter("country", code); }} onChange={(event) => { if (/^[a-zA-Z]{0,2}$/.test(event.target.value)) setCountryCode(event.target.value.toUpperCase()); }} onKeyDown={(event) => { if (event.key === "Enter" && (countryCode === "" || countryCode.length === 2)) { event.preventDefault(); setFilter("country", countryCode); } }} placeholder="Ví dụ VN" value={countryCode} />)}
        </div>
        <footer className="admin-analytics-pop__footer">
          {chips.length ? <AdminButton leadingIcon={<RotateCcw aria-hidden="true" size={14} />} onClick={() => { reset(); close(); }} size="sm" type="button" variant="ghost">Đặt lại</AdminButton> : <span />}
          <AdminButton onClick={() => { if (isUmami && path.trim() !== (query.filters.path ?? "")) setFilter("path", path.trim()); close(); }} size="sm" type="button">Xong</AdminButton>
        </footer>
      </>}
    </Popover>

    {isUmami ? <label className="admin-analytics-filters__check" title="So số liệu với kỳ liền trước có cùng độ dài"><input checked={query.compare} onChange={(event) => navigate((params) => { if (event.target.checked) params.delete("compare"); else params.set("compare", "off"); })} type="checkbox" /><span>So sánh</span></label> : null}

    <span className="admin-analytics-filters__spacer" />
    <span className="admin-analytics-filters__dates">{formatDay(query.from)} – {formatDay(query.to)}</span>
    <button aria-label="Làm mới số liệu" className="admin-analytics-filters__refresh" disabled={pending} onClick={() => startTransition(() => router.refresh())} title="Làm mới số liệu" type="button"><RefreshCw aria-hidden="true" data-spin={pending ? "true" : undefined} size={15} /></button>

    {chips.length ? <div aria-label="Bộ lọc đang áp dụng" className="admin-filter-chips admin-analytics-filters__chips" role="group">
      {chips.map((chip) => <span className="admin-filter-chip" key={chip.key}>{chip.label}<button aria-label={`Bỏ lọc ${chip.label}`} onClick={() => removeChip(chip.key)} type="button"><X aria-hidden="true" size={13} /></button></span>)}
      {chips.length > 1 ? <button className="admin-filter-chips__clear" onClick={reset} type="button">Xóa tất cả</button> : null}
    </div> : null}
    {custom ? <div className="admin-analytics-filters__custom">
      <label><span>Từ ngày</span><AdminInput max={today()} onChange={(event) => setFrom(event.target.value)} type="date" value={from} /></label>
      <label><span>Đến ngày</span><AdminInput max={today()} onChange={(event) => setTo(event.target.value)} type="date" value={to} /></label>
      <AdminButton onClick={applyCustom} size="sm" type="button" variant="secondary">Áp dụng</AdminButton>
    </div> : null}
  </section>;
}
