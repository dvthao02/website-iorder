import React, { type HTMLAttributes, type ReactNode } from "react";
import { AdminHelpTip } from "./admin-help-tip";

type AdminCardProps = HTMLAttributes<HTMLElement> & {
  children: ReactNode;
};

export function AdminCard({ children, className = "", ...props }: AdminCardProps) {
  return <section className={`admin-card ${className}`.trim()} {...props}>{children}</section>;
}

export function AdminCardHeader({ children, className = "", ...props }: AdminCardProps) {
  return <header className={`admin-card__header ${className}`.trim()} {...props}>{children}</header>;
}

/**
 * Tiêu đề thẻ kèm chú thích ⓘ thay cho đoạn mô tả nằm sẵn dưới tiêu đề. Chỉ dùng cho lời giải thích cố định;
 * số liệu, trạng thái hay liên kết cần bấm vẫn để hiện sẵn.
 */
export function AdminCardTitle({ as: Heading = "h2", children, hint, id }: { as?: "h2" | "h3"; children: string; hint?: ReactNode; id?: string }) {
  return <div className="admin-label-row"><Heading id={id}>{children}</Heading>{hint ? <AdminHelpTip label={`Giải thích: ${children}`}>{hint}</AdminHelpTip> : null}</div>;
}
