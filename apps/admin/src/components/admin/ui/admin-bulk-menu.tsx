"use client";

import { ChevronDown, ListChecks, MoreHorizontal } from "lucide-react";
import { Fragment, useContext, useEffect, useState, type CSSProperties, type MouseEvent, type ReactNode, type SyntheticEvent } from "react";

import { AdminBulkCount } from "./admin-bulk-bar";


export type AdminBulkMenuAction = {
  key: string;
  label: string;
  icon: ReactNode;
  /** Tên nhóm: các mục liền nhau cùng nhóm nằm dưới một tiêu đề nhỏ (đặt các mục cùng nhóm cạnh nhau). Có nhóm thì luôn gom vào menu. */
  group?: string;
  /** Số dòng đã chọn áp dụng được thao tác này; 0 thì thao tác không hiện. Khác số dòng đang chọn thì ghi kèm, ví dụ "Khôi phục (2)". */
  count: number;
  /** Lý do không dùng được (thiếu quyền…): nút mờ, lý do hiện khi rê chuột. */
  disabledReason?: string;
  tone?: "danger";
  onSelect?: () => void;
  /** Tải file thay cho onSelect. */
  href?: string;
};

// Quá số này (hoặc khi thao tác có nhóm) thì phần còn lại vào menu "Thêm".
const inlineLimit = 4;

/**
 * Thao tác nhanh cho các dòng đã chọn. Máy tính: thao tác áp dụng được hiện thẳng thành nút (bấm một lần), nhiều quá thì phần
 * dư vào "Thêm ▾"; điện thoại: gom vào một menu "Thao tác ▾". Thao tác không áp dụng cho dòng nào đang chọn thì ẩn hẳn.
 * Menu là <details class="admin-popover">: tự đóng khi bấm ra ngoài/Esc nhờ usePopoverDismiss trong khung CMS; danh sách
 * đặt cố định theo vị trí nút (không bị bảng có overflow ẩn cắt mất), cuộn trang thì đóng.
 */
export function AdminBulkMenu({ actions, busy }: { actions: AdminBulkMenuAction[]; busy: boolean }) {
  const selected = useContext(AdminBulkCount);
  const [position, setPosition] = useState<CSSProperties | null>(null);
  useEffect(() => {
    if (!position) return;
    const closeOnScroll = () => { for (const menu of document.querySelectorAll<HTMLDetailsElement>("details.admin-bulk-menu[open]")) menu.open = false; };
    window.addEventListener("scroll", closeOnScroll, true);
    window.addEventListener("resize", closeOnScroll);
    return () => { window.removeEventListener("scroll", closeOnScroll, true); window.removeEventListener("resize", closeOnScroll); };
  }, [position]);

  const visible = actions.filter((action) => action.count > 0);
  if (!visible.length) return <span className="admin-bulk-bar__none">Không có thao tác cho các dòng này.</span>;
  const grouped = visible.some((action) => action.group);
  const inline = grouped ? [] : visible.length > inlineLimit ? visible.slice(0, inlineLimit - 1) : visible;
  const overflow = visible.length - inline.length;
  const text = (action: AdminBulkMenuAction) => `${action.label}${selected && action.count !== selected ? ` (${action.count})` : ""}`;
  const close = (event: MouseEvent<HTMLElement>) => event.currentTarget.closest("details")?.removeAttribute("open");
  function place(event: SyntheticEvent<HTMLDetailsElement>) {
    const menu = event.currentTarget;
    const anchor = menu.querySelector("summary")?.getBoundingClientRect();
    if (!menu.open || !anchor) { setPosition(null); return; }
    const width = Math.min(260, window.innerWidth - 24);
    setPosition({ position: "fixed", top: anchor.bottom + 6, left: Math.max(12, Math.min(anchor.left, window.innerWidth - width - 12)), right: "auto", width, marginTop: 0 });
  }
  const item = (action: AdminBulkMenuAction, kind: "button" | "menu") => {
    const disabled = busy || Boolean(action.disabledReason);
    const className = kind === "button"
      ? `admin-button admin-button--${action.tone === "danger" ? "danger" : "secondary"} admin-bulk-action`
      : `admin-bulk-menu__item${action.tone === "danger" ? " admin-bulk-menu__item--danger" : ""}${inline.includes(action) ? " admin-bulk-menu__item--inline" : ""}`;
    const content = kind === "button"
      ? <>{action.icon}<span>{text(action)}</span></>
      : <><span className="admin-bulk-menu__icon">{action.icon}</span><span>{text(action)}</span></>;
    const onClick = (event: MouseEvent<HTMLElement>) => { if (kind === "menu") close(event); action.onSelect?.(); };
    return action.href && !disabled
      ? <a className={className} download href={action.href} key={action.key} onClick={kind === "menu" ? close : undefined} role={kind === "menu" ? "menuitem" : undefined}>{content}</a>
      : <button aria-disabled={disabled || undefined} className={className} disabled={disabled} key={action.key} onClick={onClick} role={kind === "menu" ? "menuitem" : undefined} title={action.disabledReason} type="button">{content}</button>;
  };

  return <>
    {inline.length ? <div aria-busy={busy || undefined} className="admin-bulk-actions">{inline.map((action) => item(action, "button"))}{busy ? <span className="admin-bulk-bar__none">Đang xử lý…</span> : null}</div> : null}
    <details className={`admin-popover admin-bulk-menu${overflow ? "" : " admin-bulk-menu--compact-only"}${inline.length ? "" : " admin-bulk-menu--always"}`} onToggle={place}>
      <summary aria-label="Chọn thao tác cho các dòng đã chọn"><span className="admin-button admin-button--secondary">
        {busy ? <span>Đang xử lý…</span> : <>
          <span className="admin-bulk-menu__more"><MoreHorizontal aria-hidden="true" size={15} />Thêm</span>
          <span className="admin-bulk-menu__all"><ListChecks aria-hidden="true" size={15} />Thao tác</span>
        </>}
        <ChevronDown aria-hidden="true" size={14} />
      </span></summary>
      <div className="admin-header-popover admin-bulk-menu__list" role="menu" style={position ?? undefined}>
        {visible.map((action, index) => <Fragment key={action.key}>
          {action.group && action.group !== visible[index - 1]?.group ? <div className="admin-bulk-menu__group" role="presentation">{action.group}</div> : null}
          {item(action, "menu")}
        </Fragment>)}
      </div>
    </details>
  </>;
}
