import { ChevronDown } from "lucide-react";
import { useState } from "react";

import type { NavigationItems, NavigationLocation } from "@iorder/shared/server/navigation/navigation.contract";

import { descendants, type NavigationItem } from "./navigation-tree-ops";

/**
 * Mô phỏng đầu trang / chân trang của website từ bản đang sửa (kể cả chưa lưu). Website chỉ hiện hai cấp (cấp sâu hơn gộp vào
 * cấp 2) và tối đa 2 nút tư vấn. Menu đang chọn tab thì bấm được để sửa, phần còn lại làm mờ.
 */
export function NavigationPreview({ branchName, buttons, disabled, footer, header, location, onEdit }: {
  /** Tên ngắn của website nhánh: hiện sau logo iOrder và một vạch ngăn, giống đầu trang thật của nhánh. */
  branchName?: string;
  header: NavigationItems;
  buttons: NavigationItems;
  footer: NavigationItems;
  location: NavigationLocation;
  disabled: boolean;
  onEdit: (item: NavigationItem) => void;
}) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const roots = (items: NavigationItems) => items.filter((item) => !item.parentKey && item.isEnabled);
  const childrenOf = (items: NavigationItems, key: string) => {
    const enabled = items.filter((item) => item.isEnabled);
    const keys = descendants(enabled, key);
    return enabled.filter((item) => item.key !== key && keys.has(item.key));
  };
  const entry = (item: NavigationItem, className: string, editable: boolean) => <button className={className} disabled={disabled || !editable} onClick={() => onEdit(item)} title={editable ? `Sửa ${item.label}` : undefined} type="button">{item.label}</button>;

  if (location === "footer") {
    const columns = roots(footer);
    return <div className="admin-nav-mock admin-nav-mock--footer">
      {columns.length ? <ul className="admin-nav-mock__columns">{columns.map((column) => <li key={column.key}>
        {entry(column, "admin-nav-mock__heading", true)}
        <ul>{childrenOf(footer, column.key).map((child) => <li key={child.key}>{entry(child, "admin-nav-mock__link", true)}</li>)}</ul>
      </li>)}</ul> : <p className="admin-nav-mock__empty">Chân trang chưa có liên kết nào đang hiện.</p>}
    </div>;
  }

  const links = roots(header);
  const openChildren = openKey ? childrenOf(header, openKey) : [];
  const actions = roots(buttons).slice(0, 2);
  // Bảng thả xuống nằm đè lên "thân trang" giả: chừa đủ chỗ để không bị cắt.
  const dropdownRows = openChildren.length > 4 ? Math.ceil(openChildren.length / 2) : openChildren.length;

  return <div className="admin-nav-mock" style={dropdownRows ? { paddingBottom: dropdownRows * 32 + 24 } : undefined}>
    <div className="admin-nav-mock__bar">
      <span aria-hidden="true" className="admin-nav-mock__logo">iOrder</span>
      {branchName ? <><span aria-hidden="true" className="admin-nav-mock__divider" /><span aria-hidden="true" className="admin-nav-mock__logo">{branchName}</span></> : null}
      <ul className="admin-nav-mock__menu" data-dimmed={location !== "header" || undefined}>{links.map((link) => {
        const children = childrenOf(header, link.key);
        const open = openKey === link.key && children.length > 0;
        return <li key={link.key}>
          <span className="admin-nav-mock__entry" data-open={open || undefined}>
            {entry(link, "admin-nav-mock__link", location === "header")}
            {children.length ? <button aria-expanded={open} aria-label={`${open ? "Đóng" : "Mở"} menu con của ${link.label}`} className="admin-nav-mock__caret" onClick={() => setOpenKey(open ? null : link.key)} type="button"><ChevronDown aria-hidden="true" size={14} /></button> : null}
          </span>
          {open ? <ul className={children.length > 4 ? "admin-nav-mock__dropdown admin-nav-mock__dropdown--wide" : "admin-nav-mock__dropdown"}>{children.map((child) => <li key={child.key}>{entry(child, "admin-nav-mock__link", location === "header")}</li>)}</ul> : null}
        </li>;
      })}</ul>
      <span className="admin-nav-mock__ctas" data-dimmed={location !== "header_cta" || undefined}>{actions.map((action, index) => <span key={action.key}>{entry(action, index === actions.length - 1 ? "admin-nav-mock__cta admin-nav-mock__cta--primary" : "admin-nav-mock__cta", location === "header_cta")}</span>)}</span>
    </div>
  </div>;
}
