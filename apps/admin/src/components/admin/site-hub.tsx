import { ArrowRight, ChevronRight, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

import { AdminCard } from "./ui/admin-card";
import { AdminHelpTip } from "./ui/admin-help-tip";
import { AdminStatusBadge, type AdminFeedbackTone } from "./ui/admin-feedback";
import { AdminRouteTabs } from "./ui/admin-route-tabs";

// Màn chính của một mục trên thanh bên (Sản phẩm, Giao diện & điều hướng, website nhánh iOrder EV…): cấp 4 là tab trong màn (?tab=),
// cấp 5 là danh sách trang/mục trong tab. Mỗi dòng mở màn sửa riêng của trang đó (đường dẫn, trạng thái xuất bản riêng); màn sửa nhận
// `?from=` để thanh vị trí và nút đóng quay về đúng tab này.

export type ContentStatus = "draft" | "review" | "scheduled" | "published" | "archived";

const statusLabels: Record<ContentStatus, [string, AdminFeedbackTone]> = {
  draft: ["Bản nháp", "neutral"], review: ["Chờ duyệt", "warning"], scheduled: ["Hẹn giờ", "info"], published: ["Đã xuất bản", "success"], archived: ["Lưu trữ", "neutral"],
};

export function ContentStatusBadge({ status }: { status: ContentStatus }) {
  const [label, tone] = statusLabels[status];
  return <AdminStatusBadge tone={tone}>{label}</AdminStatusBadge>;
}

/** Tab của màn: `tabs[0]` là tab mặc định (không ghi ?tab= vào địa chỉ). */
export function SiteHubTabs<Value extends string>({ basePath, label, tabs, value }: { basePath: string; label: string; tabs: ReadonlyArray<{ value: Value; label: string }>; value: Value }) {
  return <AdminRouteTabs ariaLabel={label} items={tabs.map((tab, index) => ({ label: tab.label, value: tab.value, href: index === 0 ? basePath : `${basePath}?tab=${tab.value}` }))} value={value} />;
}

/** Đọc ?tab= của màn; giá trị lạ hoặc trống thì về tab đầu. */
export function hubTab<Value extends string>(tabs: ReadonlyArray<{ value: Value }>, raw: string | string[] | undefined): Value {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return tabs.find((tab) => tab.value === value)?.value ?? tabs[0].value;
}

export type SiteHubRow = {
  key: string;
  label: string;
  /** Màn sửa của dòng: cả dòng bấm được. Không có thì dòng chỉ để đọc. */
  href?: string;
  /** Đường dẫn công khai trên website. */
  path?: string;
  status?: ContentStatus;
  /** Chữ phụ dưới tên (số mục, nhóm…). */
  meta?: ReactNode;
  /** Nhãn nhỏ cạnh tên (Trang chủ…). */
  badge?: string;
  icon?: LucideIcon;
  actions?: ReactNode;
};

function hubId(title: string) {
  return `hub-${title.normalize("NFD").replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase()}`;
}

/** Danh sách cấp 5 trong tab: mỗi dòng một trang/mục, bấm dòng để mở màn sửa. */
export function SiteHubList({ actions, description, empty, hint, icon, rows, title }: { actions?: ReactNode; description?: ReactNode; empty?: string; hint?: ReactNode; icon?: LucideIcon; rows: SiteHubRow[]; title: string }) {
  const id = hubId(title);
  return <AdminCard aria-labelledby={id} className="admin-hub-card">
    <header>
      <div>
        <div className="admin-label-row"><h2 id={id}>{title}</h2><span className="admin-hub-count">{rows.length}</span>{hint ? <AdminHelpTip label={`Giải thích: ${title}`}>{hint}</AdminHelpTip> : null}</div>
        {description ? <p>{description}</p> : null}
      </div>
      {actions ? <div className="admin-hub-list__header-actions">{actions}</div> : null}
    </header>
    {rows.length ? <ul className="admin-hub-list" role="list">{rows.map((row) => {
      const Icon = row.icon ?? icon;
      return <li className={row.href ? "admin-hub-row admin-hub-row--link" : "admin-hub-row"} key={row.key}>
        {Icon ? <span aria-hidden="true" className="admin-hub-row__icon"><Icon size={18} /></span> : null}
        <div className="admin-hub-row__main">
          <div className="admin-hub-row__title">
            {row.href ? <Link className="admin-hub-row__link" href={row.href}>{row.label}</Link> : <strong>{row.label}</strong>}
            {row.badge ? <span className="admin-hub-row__badge">{row.badge}</span> : null}
            {row.path ? <code className="admin-hub-row__path">{row.path}</code> : null}
          </div>
          {row.meta ? <p className="admin-hub-row__meta">{row.meta}</p> : null}
        </div>
        <div className="admin-hub-row__side">
          {row.status ? <ContentStatusBadge status={row.status} /> : null}
          {row.actions ? <div className="admin-hub-row__actions">{row.actions}</div> : null}
          {row.href ? <ChevronRight aria-hidden="true" className="admin-hub-row__chevron" size={18} /> : null}
        </div>
      </li>;
    })}</ul> : <p className="admin-hub-empty">{empty ?? "Chưa có mục nào."}</p>}
  </AdminCard>;
}

/** Ô số liệu ở tab Tổng quan, bấm để tới danh sách tương ứng. */
export function SiteHubStats({ items }: { items: ReadonlyArray<{ label: string; value: string; href?: string; note?: string; icon?: LucideIcon }> }) {
  return <div className="admin-hub-stats">{items.map((item) => {
    const Icon = item.icon;
    const body = <>
      {Icon ? <span aria-hidden="true" className="admin-hub-stats__icon"><Icon size={20} /></span> : null}
      <span className="admin-hub-stats__text">
        <span className="admin-hub-stats__label">{item.label}</span>
        <span className="admin-hub-stats__value">{item.value}</span>
        {item.note ? <span className="admin-hub-stats__note">{item.note}</span> : null}
      </span>
      {item.href ? <ArrowRight aria-hidden="true" className="admin-hub-stats__arrow" size={16} /> : null}
    </>;
    return item.href ? <Link className="admin-hub-stats__item" href={item.href} key={item.label}>{body}</Link> : <div className="admin-hub-stats__item" key={item.label}>{body}</div>;
  })}</div>;
}

/** Lối tắt tới từng phần (tab) của một màn, kèm mô tả ngắn: dùng ở tab Tổng quan và trang Website nhánh. */
export function SiteHubShortcuts({ items }: { items: ReadonlyArray<{ label: string; href: string; description?: string; icon?: LucideIcon }> }) {
  return <ul className="admin-hub-shortcuts" role="list">{items.map((item) => {
    const Icon = item.icon;
    return <li key={item.href}><Link className="admin-hub-shortcuts__item" href={item.href}>
      {Icon ? <span aria-hidden="true" className="admin-hub-shortcuts__icon"><Icon size={18} /></span> : null}
      <span className="admin-hub-shortcuts__text"><strong>{item.label}</strong>{item.description ? <span>{item.description}</span> : null}</span>
      <ChevronRight aria-hidden="true" className="admin-hub-shortcuts__chevron" size={16} />
    </Link></li>;
  })}</ul>;
}
