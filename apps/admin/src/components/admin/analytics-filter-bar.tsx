"use client";

import { RotateCcw } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";

import { analyticsDevices, type AnalyticsQuery } from "@iorder/shared/server/analytics/analytics-query";
import type { AnalyticsFilterOptions } from "@iorder/shared/server/analytics/analytics-report";
import { dashboardRanges } from "@iorder/shared/server/dashboard/dashboard-range";

import { countryLabel, deviceLabel, referrerLabel } from "@/lib/analytics-labels";

import { AdminButton } from "./ui/admin-button";
import { useAdminToast } from "./ui/admin-feedback";
import { AdminInput } from "./ui/admin-input";

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date());

function withCurrent(items: Array<{ value: string; visitors: number }>, current: string | undefined) {
  const list = items.filter((item) => item.value);
  return current && !list.some((item) => item.value.toLowerCase() === current.toLowerCase()) ? [{ value: current, visitors: 0 }, ...list] : list;
}

/**
 * Bộ lọc dùng chung của mọi tab: khoảng thời gian (7/30/90 ngày hoặc ngày tùy chọn), so với kỳ trước, nguồn, thiết bị, quốc gia, đường dẫn.
 * Toàn bộ nằm trong địa chỉ URL (chia sẻ, tải lại và nút Quay lại đều giữ nguyên); đổi bộ lọc thì về trang 1 của bảng.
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
  const hasFilters = Boolean(query.filters.country || query.filters.device || query.filters.referrer || query.filters.path);
  const reset = () => navigate((params) => { for (const key of ["country", "device", "source", "path"]) params.delete(key); setPath(""); setCountryCode(""); });

  const countries = withCurrent(options?.countries ?? [], query.filters.country);
  const referrers = withCurrent(options?.referrers ?? [], query.filters.referrer);

  const select = (label: string, key: string, value: string | undefined, all: string, entries: Array<{ value: string; text: string }>) => <select aria-label={label} className="admin-input" onChange={(event) => setFilter(key, event.target.value)} title={label} value={value ?? ""}>
    <option value="">{all}</option>
    {entries.map((entry) => <option key={entry.value} value={entry.value}>{entry.text}</option>)}
  </select>;

  return <section aria-busy={pending} aria-label="Bộ lọc thống kê" className="admin-analytics-filters" data-pending={pending ? "true" : undefined}>
    <div aria-label="Khoảng thời gian" className="admin-range-filter" role="group">
      {dashboardRanges.map((range) => <button aria-current={query.preset === range ? "true" : undefined} className="admin-range-filter__item" key={range} onClick={() => setRange(range)} type="button">{range} ngày</button>)}
      <button aria-current={custom ? "true" : undefined} className="admin-range-filter__item" onClick={startCustom} type="button">Tùy chọn</button>
    </div>
    {isUmami ? <label className="admin-analytics-filters__check"><input checked={query.compare} onChange={(event) => navigate((params) => { if (event.target.checked) params.delete("compare"); else params.set("compare", "off"); })} type="checkbox" /><span>So với kỳ trước</span></label> : null}
    <span aria-hidden="true" className="admin-analytics-filters__divider" />
    {isUmami ? <>
      {select("Lọc theo nguồn", "source", query.filters.referrer, "Tất cả nguồn", referrers.map((item) => ({ value: item.value, text: referrerLabel(item.value) })))}
      {select("Lọc theo thiết bị", "device", query.filters.device, "Tất cả thiết bị", analyticsDevices.map((device) => ({ value: device, text: deviceLabel(device) })))}
      {select("Lọc theo quốc gia", "country", query.filters.country, "Tất cả quốc gia", countries.map((item) => ({ value: item.value, text: countryLabel(item.value) })))}
      <AdminInput aria-label="Lọc theo đường dẫn chứa" className="admin-analytics-filters__path" maxLength={200} onBlur={() => { if (path.trim() !== (query.filters.path ?? "")) setFilter("path", path.trim()); }} onChange={(event) => setPath(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") setFilter("path", path.trim()); }} placeholder="Đường dẫn chứa… (/news)" value={path} />
    </> : <AdminInput aria-label="Lọc theo mã quốc gia" maxLength={2} onBlur={() => { const code = countryCode.trim().toUpperCase(); if (code === "" || code.length === 2) setFilter("country", code); }} onChange={(event) => { if (/^[a-zA-Z]{0,2}$/.test(event.target.value)) setCountryCode(event.target.value.toUpperCase()); }} onKeyDown={(event) => { if (event.key === "Enter" && (countryCode === "" || countryCode.length === 2)) setFilter("country", countryCode); }} placeholder="Mã quốc gia (VN)" style={{ width: 150 }} value={countryCode} />}
    {hasFilters ? <AdminButton leadingIcon={<RotateCcw aria-hidden="true" size={14} />} onClick={reset} size="sm" type="button" variant="ghost">Đặt lại</AdminButton> : null}
    {custom ? <div className="admin-analytics-filters__custom">
      <label><span>Từ ngày</span><AdminInput max={today()} onChange={(event) => setFrom(event.target.value)} type="date" value={from} /></label>
      <label><span>Đến ngày</span><AdminInput max={today()} onChange={(event) => setTo(event.target.value)} type="date" value={to} /></label>
      <AdminButton onClick={applyCustom} size="sm" type="button" variant="secondary">Áp dụng</AdminButton>
    </div> : null}
  </section>;
}
