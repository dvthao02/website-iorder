"use client";

import { Plug } from "lucide-react";
import { useState, type ReactNode } from "react";

import { AdminButton } from "./ui/admin-button";
import { AdminSidePanel } from "./ui/admin-side-panel";

/**
 * Nút "Quản lý kết nối" đặt cạnh trạng thái kết nối của một màn (Search Console, Thống kê truy cập): mở khung bên với thông tin kết nối,
 * nút kết nối lại/ngắt kết nối và khóa của công cụ đó, để không phải tìm ở cuối màn hay ở màn khác.
 */
export function ConnectionPanelButton({ title, description, children, label = "Quản lý kết nối" }: { title: string; description?: string; children: ReactNode; label?: string }) {
  const [open, setOpen] = useState(false);
  return <>
    <AdminButton leadingIcon={<Plug aria-hidden="true" />} onClick={() => setOpen(true)} size="sm" variant="secondary">{label}</AdminButton>
    <AdminSidePanel className="admin-connection-panel" closeLabel="Đóng" isOpen={open} label={title} onClose={() => setOpen(false)}>
      <div className="admin-connection-panel__body">
        <header><h2>{title}</h2>{description ? <p>{description}</p> : null}</header>
        {children}
      </div>
    </AdminSidePanel>
  </>;
}
