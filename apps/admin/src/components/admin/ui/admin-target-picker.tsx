"use client";

import { Link2, Search } from "lucide-react";
import { useId, useState, type KeyboardEvent } from "react";

import type { NavigationTarget } from "@iorder/shared/server/navigation/navigation.contract";

import { AdminHelpTip } from "./admin-help-tip";

export const normalizeSearch = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").replace(/Đ/g, "D").toLowerCase();

/** Chọn trang đích: gõ để tìm trong nội dung đã xuất bản thuộc loại đang chọn. */
export function TargetPicker({ contentId, invalid, onPick, targets }: { contentId: string | null; invalid: boolean; onPick: (target: NavigationTarget) => void; targets: NavigationTarget[] }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [changing, setChanging] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const chosen = targets.find((target) => target.id === contentId);
  const search = normalizeSearch(query.trim());
  const matches = (search ? targets.filter((target) => normalizeSearch(`${target.label} ${target.url}`).includes(search)) : targets).slice(0, 8);

  if (chosen && !changing) return <div className="admin-field">
    <span>Trang đích</span>
    <div className="admin-link-picker__linked">
      <Link2 aria-hidden="true" size={16} />
      <span><strong>{chosen.label}</strong><small>{chosen.typeLabel} · {chosen.url}</small></span>
      <button className="admin-link-picker__change" onClick={() => { setChanging(true); setQuery(""); setOpen(true); }} type="button">Đổi trang</button>
    </div>
    <AdminHelpTip className="admin-help-tip--corner" label="Giải thích liên kết trực tiếp">Liên kết trực tiếp: tự cập nhật khi nội dung đổi đường dẫn, tự ẩn khi bị gỡ xuất bản.</AdminHelpTip>
  </div>;

  function pick(target: NavigationTarget) { onPick(target); setOpen(false); setChanging(false); setQuery(""); }
  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") { event.preventDefault(); setOpen(true); setActive((current) => Math.min(current + 1, matches.length - 1)); }
    if (event.key === "ArrowUp") { event.preventDefault(); setActive((current) => Math.max(current - 1, 0)); }
    if (event.key === "Enter") { event.preventDefault(); if (open && matches[active]) pick(matches[active]); }
    if (event.key === "Escape" && open) { event.preventDefault(); event.stopPropagation(); setOpen(false); }
  }

  return <div className="admin-field admin-link-picker">
    <label htmlFor={`${id}-input`}>Trang đích</label>
    <div className="admin-link-picker__control">
      <Search aria-hidden="true" size={15} />
      <input aria-autocomplete="list" aria-controls={`${id}-list`} aria-expanded={open && matches.length > 0} aria-invalid={invalid || undefined} autoComplete="off" className="admin-input" data-field="target" id={`${id}-input`}
        onBlur={() => setTimeout(() => setOpen(false), 120)} onChange={(event) => { setQuery(event.target.value); setOpen(true); setActive(0); }} onClick={() => setOpen(true)} onKeyDown={onKeyDown}
        placeholder="Gõ tên hoặc đường dẫn để tìm" role="combobox" value={query} />
    </div>
    {open ? <ul className="admin-link-picker__list" id={`${id}-list`} role="listbox">{matches.length ? matches.map((target, index) => <li aria-selected={index === active} key={`${target.linkType}:${target.id}`} onMouseDown={(event) => { event.preventDefault(); pick(target); }} onMouseEnter={() => setActive(index)} role="option">
      <strong>{target.label}</strong><small>{target.typeLabel} · {target.url}</small>
    </li>) : <li className="admin-help">Không thấy nội dung đã xuất bản phù hợp.</li>}</ul> : null}
    {chosen ? <span className="admin-help"><button className="admin-link-picker__change" onClick={() => { setChanging(false); setOpen(false); }} type="button">Giữ trang cũ</button></span> : null}
  </div>;
}
