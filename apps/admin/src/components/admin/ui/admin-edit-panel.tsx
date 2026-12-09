"use client";

import { Pencil } from "lucide-react";
import React, { useCallback, useState, type FormEvent, type ReactNode } from "react";

import { AdminButton } from "./admin-button";
import { AdminCard, AdminCardTitle } from "./admin-card";
import { useAdminConfirm } from "./admin-confirm-dialog";
import { AdminSidePanel } from "./admin-side-panel";

export type AdminSummaryItem = { label: string; value: ReactNode; wide?: boolean };

/**
 * Thẻ xem thông tin ở màn Cài đặt: chỉ đọc, nút bút chì "Chỉnh sửa" mở khung trượt nửa màn hình để nhập.
 * Người vận hành không nhập thẳng trên trang nên không lỡ tay sửa; chỉ khi bấm Lưu trong khung mới đăng lên website.
 */
export function AdminSummaryCard({ canEdit = true, children, description, editLabel = "Chỉnh sửa", id, items, onEdit, status, title }: {
  canEdit?: boolean;
  /** Nội dung thêm bên dưới danh sách (ví dụ hình xem trước). */
  children?: ReactNode;
  /** Lời giải thích cố định, hiện trong chú thích ⓘ cạnh tiêu đề. */
  description?: ReactNode;
  editLabel?: string;
  id: string;
  items?: AdminSummaryItem[];
  onEdit: () => void;
  /** Nhãn trạng thái cạnh nút (ví dụ “Có thay đổi chưa lưu”). */
  status?: ReactNode;
  title: string;
}) {
  return <AdminCard aria-labelledby={`${id}-title`} data-testid={`${id}-summary`}>
    <header>
      <div><AdminCardTitle hint={description} id={`${id}-title`}>{title}</AdminCardTitle></div>
      <span className="inline-flex flex-wrap items-center gap-2">{status}
        <AdminButton aria-label={`${editLabel}: ${title}`} data-testid={`${id}-edit`} disabled={!canEdit} leadingIcon={<Pencil aria-hidden="true" size={16} />} onClick={onEdit} variant="secondary">{editLabel}</AdminButton></span>
    </header>
    {items?.length ? <dl className="admin-description-list admin-summary-list">
      {items.map((item) => <div className={item.wide ? "admin-summary-list__wide" : undefined} key={item.label}>
        <dt>{item.label}</dt>
        <dd>{item.value === null || item.value === undefined || item.value === "" ? <span className="admin-text-muted">Chưa nhập</span> : item.value}</dd>
      </div>)}
    </dl> : null}
    {children}
  </AdminCard>;
}

/** Trạng thái đóng/mở khung sửa; đóng khi còn thay đổi chưa lưu thì hỏi xác nhận rồi mới bỏ. */
export function useAdminEditPanel({ busy, dirty, discard }: { busy: boolean; dirty: boolean; discard: () => void }) {
  const [isOpen, setOpen] = useState(false);
  const { confirm } = useAdminConfirm();
  const open = useCallback(() => setOpen(true), []);
  /** Đóng ngay, giữ nguyên dữ liệu (dùng sau khi lưu thành công). */
  const finish = useCallback(() => setOpen(false), []);
  const cancel = useCallback(async () => {
    if (busy) return;
    if (dirty && !await confirm({ cancelLabel: "Tiếp tục sửa", confirmLabel: "Bỏ thay đổi", message: "Các thay đổi chưa lưu trong khung này sẽ bị bỏ.", title: "Bỏ thay đổi chưa lưu?", tone: "danger" })) return;
    discard();
    setOpen(false);
  }, [busy, confirm, dirty, discard]);
  return { isOpen, open, finish, cancel };
}

/** Khung trượt nửa màn hình chứa biểu mẫu sửa; nút Lưu ở chân khung gửi biểu mẫu `id`. */
/** Độ rộng khung so với vùng làm việc (không tính thanh điều hướng): sm 30%, md 50%, lg 100%. */
export type AdminEditPanelSize = "sm" | "md" | "lg";
const panelWidthClass: Record<AdminEditPanelSize, string> = { sm: "admin-side-panel--w30", md: "admin-side-panel--w50", lg: "admin-side-panel--w100" };

export function AdminEditPanel({ busy = false, canUpdate = true, children, dirty, id, isOpen, label, note, onCancel, onSubmit, pending = false, saveLabel, size = "sm", title }: {
  busy?: boolean;
  canUpdate?: boolean;
  children: ReactNode;
  dirty: boolean;
  id: string;
  isOpen: boolean;
  /** Tên khung cho trình đọc màn hình. */
  label?: string;
  note?: ReactNode;
  onCancel: () => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  /** Việc nền chưa xong (đang tải ảnh) thì chưa cho lưu. */
  pending?: boolean;
  saveLabel: string;
  /** Chọn theo lượng nội dung: biểu mẫu ngắn `sm`, nhiều nhóm trường `md`, nhiều lựa chọn kèm xem trước `lg`. */
  size?: AdminEditPanelSize;
  title: string;
}) {
  return <AdminSidePanel
    className={panelWidthClass[size]}
    footer={<>
      <span className="admin-list-manager__footer-start" role="status">{pending ? "Đang tải ảnh lên…" : busy ? "Đang lưu…" : dirty ? "Có thay đổi chưa lưu." : ""}</span>
      <AdminButton disabled={busy} onClick={onCancel} variant="secondary">Hủy</AdminButton>
      <AdminButton disabled={busy || pending || !dirty || !canUpdate} form={id} type="submit">{busy ? "Đang lưu…" : saveLabel}</AdminButton>
    </>}
    isOpen={isOpen}
    label={label ?? title}
    onClose={onCancel}
  >
    <form id={id} noValidate onSubmit={onSubmit}>
      <header className="admin-list-manager__panel-header">
        <p>Chỉnh sửa</p>
        <h2>{title}</h2>
        {note ? <small>{note}</small> : null}
      </header>
      <div className="admin-list-manager__form">{children}</div>
    </form>
  </AdminSidePanel>;
}
