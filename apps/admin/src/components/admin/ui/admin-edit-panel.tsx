"use client";

import { Pencil } from "lucide-react";
import React, { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";

import { AdminButton } from "./admin-button";
import { AdminCard } from "./admin-card";
import { useAdminConfirm } from "./admin-confirm-dialog";
import { AdminPageBarActions } from "./admin-page-bar";
import { AdminSidePanel } from "./admin-side-panel";

export type AdminSettingsRow = {
  label: string;
  value: ReactNode;
  /** id ô nhập trong khung sửa: bấm dòng này mở khung và nhảy tới đúng ô. */
  field: string;
  /** Chữ hiện khi chưa nhập (nói luôn website đang thế nào nếu để trống). */
  empty?: string;
};
export type AdminSettingsGroup = { title: string; description: ReactNode; rows: AdminSettingsRow[] };

/**
 * Bảng cài đặt chỉ đọc: mỗi nhóm một hàng (tên nhóm và nơi hiện trên website bên trái, các giá trị bên phải).
 * Bấm một dòng mở khung sửa ngay tại ô đó; nút "Chỉnh sửa" của cả bảng nằm trên thanh tiêu đề.
 */
export function AdminSettingsSheet({ canEdit = true, editLabel = "Chỉnh sửa", groups, id, onEdit, stacked = false }: {
  canEdit?: boolean;
  /** Mỗi nhóm một hàng đầy bề ngang (tên nhóm trên, các dòng dưới) kể cả màn rộng, thay vì các nhóm đứng cạnh nhau thành cột. */
  stacked?: boolean;
  editLabel?: string;
  groups: AdminSettingsGroup[];
  id: string;
  onEdit: (field?: string) => void;
}) {
  return <>
    <AdminPageBarActions>
      <AdminButton data-testid={`${id}-edit`} disabled={!canEdit} leadingIcon={<Pencil aria-hidden="true" size={16} />} onClick={() => onEdit()}>{editLabel}</AdminButton>
    </AdminPageBarActions>
    <AdminCard className={stacked ? "admin-sheet admin-sheet--stacked" : "admin-sheet"} data-testid={`${id}-summary`}>
      {groups.map((group, index) => <section aria-labelledby={`${id}-group-${index}`} key={group.title}>
        <div className="admin-sheet__intro">
          <h2 id={`${id}-group-${index}`}>{group.title}</h2>
          <p>{group.description}</p>
        </div>
        <dl>
          {group.rows.map((row) => <div data-editable={canEdit ? "" : undefined} key={row.label}>
            <dt>{row.label}</dt>
            <dd>{row.value === null || row.value === undefined || row.value === "" ? <span className="admin-sheet__empty">{row.empty ?? "Chưa nhập"}</span> : row.value}</dd>
            {canEdit ? <dd className="admin-sheet__edit"><button aria-label={`Sửa ${row.label}`} onClick={() => onEdit(row.field)} type="button"><Pencil aria-hidden="true" size={15} /></button></dd> : null}
          </div>)}
        </dl>
      </section>)}
    </AdminCard>
  </>;
}

/** Trạng thái đóng/mở khung sửa; đóng khi còn thay đổi chưa lưu thì hỏi xác nhận rồi mới bỏ. */
export function useAdminEditPanel({ busy, dirty, discard }: { busy: boolean; dirty: boolean; discard: () => void }) {
  const [isOpen, setOpen] = useState(false);
  const { confirm } = useAdminConfirm();
  const focusField = useRef<string | null>(null);
  /** Truyền id ô nhập để mở khung và đứng sẵn ở ô đó. Nơi gọi bằng `onClick={open}` đưa vào sự kiện chuột nên chỉ nhận chuỗi. */
  const open = useCallback((field?: unknown) => { focusField.current = typeof field === "string" ? field : null; setOpen(true); }, []);
  useEffect(() => {
    const target = focusField.current;
    if (!isOpen || !target) return;
    focusField.current = null;
    // Đợi khung vẽ xong và bẫy focus đặt focus đầu tiên, rồi mới chuyển tới ô cần sửa.
    const frame = requestAnimationFrame(() => {
      const element = document.getElementById(target);
      element?.scrollIntoView({ block: "center" });
      element?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [isOpen]);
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
