import { CircleCheck, CircleX, Info, Megaphone, MessageSquareText, TriangleAlert, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/*
 * Message: khung báo một câu/đoạn ngắn theo mức độ (chuyển từ Message của PrimeVue sang React, không thêm thư viện);
 * là thành phần cố định của giao diện (thông báo của biểu mẫu…), không phải nội dung người soạn chèn vào bài.
 * - severity: info | success | warn | error | secondary | contrast (màu lấy từ token accent-* trong globals.css, CSS `.message`).
 * - variant: filled (nền nhạt, mặc định) | outlined (chỉ viền) | simple (chỉ chữ có màu, không khung).
 * - size: small | large; bỏ trống = cỡ chữ của chỗ đặt.
 * - icon: thiếu = biểu tượng mặc định của mức độ; false = không biểu tượng; hoặc một biểu tượng tự chọn.
 * Không có trạng thái nên dùng được ở component máy chủ; cần nút đóng hoặc tự ẩn sau `life` ms thì dùng DismissibleMessage.
 */
export type MessageSeverity = "info" | "success" | "warn" | "error" | "secondary" | "contrast";
export type MessageVariant = "filled" | "outlined" | "simple";
export type MessageSize = "small" | "large";

export const messageIcons: Record<MessageSeverity, LucideIcon> = {
  info: Info,
  success: CircleCheck,
  warn: TriangleAlert,
  error: CircleX,
  secondary: MessageSquareText,
  contrast: Megaphone,
};

export type MessageProps = {
  severity?: MessageSeverity;
  variant?: MessageVariant;
  size?: MessageSize;
  icon?: ReactNode | false;
  /** Vai trò cho trình đọc màn hình: lỗi dùng "alert" (đọc ngay), trạng thái dùng "status"; nội dung tĩnh trong bài để trống. */
  role?: "alert" | "status";
  className?: string;
  /** Vùng bên phải (ví dụ nút đóng). */
  action?: ReactNode;
  children: ReactNode;
};

export function Message({ severity = "info", variant = "filled", size, icon, role, className = "", action, children }: MessageProps) {
  const Icon = messageIcons[severity] ?? Info;
  const glyph = icon === false ? null : icon ?? <Icon aria-hidden="true" strokeWidth={2.1} />;
  return <div className={`message ${className}`.trim()} data-severity={severity} data-size={size} data-variant={variant} role={role}>
    {glyph ? <span aria-hidden="true" className="message__icon">{glyph}</span> : null}
    <div className="message__text">{children}</div>
    {action}
  </div>;
}
