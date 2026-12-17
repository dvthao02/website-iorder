import { AdminPage } from "@/components/admin/ui/admin-page";
import { AdminPageBarHelp } from "@/components/admin/ui/admin-page-bar";
import type { ReactNode } from "react";

type SettingsDetailPageProps = {
  /** Nội dung tự có khung thẻ riêng nên không bọc thêm section (mặc định có bọc). */
  bare?: boolean;
  className?: string;
  /** Không còn hiển thị: thanh vị trí của khung CMS đã cho biết nhóm. */
  eyebrow?: string;
  /** Nội dung tự vẽ tiêu đề h1 và lời giới thiệu hiện rõ, nên bỏ h1 ẩn và nút ⓘ trên thanh trên cùng. */
  ownHeading?: boolean;
  title: string;
  description: string;
  children: ReactNode;
};

export function SettingsDetailPage({ bare = false, className, title, description, ownHeading = false, children }: SettingsDetailPageProps) {
  return <AdminPage className={className}>
    {ownHeading ? null : <><h1 className="sr-only">{title}</h1><AdminPageBarHelp>{description}</AdminPageBarHelp></>}
    {bare ? children : <section className="admin-settings-page__section">{children}</section>}
  </AdminPage>;
}
