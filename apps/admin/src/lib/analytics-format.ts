import type { AnalyticsUnit } from "@iorder/shared/server/analytics/analytics-query";

// Định dạng số liệu dùng chung của trang Thống kê truy cập (người dùng thấy chữ giờ Việt Nam, số kiểu vi-VN).

export const numberFormat = new Intl.NumberFormat("vi-VN");
export const percentFormat = new Intl.NumberFormat("vi-VN", { style: "percent", maximumFractionDigits: 1 });
export const shareFormat = new Intl.NumberFormat("vi-VN", { style: "percent", maximumFractionDigits: 0 });

export function formatDuration(seconds: number | null) {
  if (seconds === null) return "—";
  const minutes = Math.floor(seconds / 60);
  return minutes > 0 ? `${minutes} phút ${seconds % 60} giây` : `${seconds} giây`;
}

export type Delta = { direction: "up" | "down" | "flat"; text: string } | null;

/**
 * So kỳ này với kỳ liền trước. null khi không so được (kỳ trước bằng 0 hoặc thiếu số liệu): nơi hiển thị phải ghi "Chưa đủ dữ liệu để so sánh",
 * không được hiện 0% hay vô cực vì như vậy là bịa ra một con số.
 */
export function computeDelta(current: number | null, previous: number | null): Delta {
  if (current === null || previous === null || previous === 0) return null;
  const ratio = (current - previous) / previous;
  if (Math.abs(ratio) < 0.0005) return { direction: "flat", text: "0%" };
  return { direction: ratio > 0 ? "up" : "down", text: `${ratio > 0 ? "+" : "−"}${percentFormat.format(Math.abs(ratio))}` };
}

// Ngày giờ ghép thủ công từ chuỗi YYYY-MM-DD: định dạng Intl của vi-VN khác nhau giữa trình duyệt và Node (05/12 hay 05-12), còn nhãn ở đây phải cố định.
const weekdayNames = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
const dayMonth = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
const monthYear = (date: string) => `${date.slice(5, 7)}/${date.slice(0, 4)}`;

/** Nhãn trục ngắn của một nhóm: ngày "05/12", tuần "01/12", tháng "12/2026". */
export function trendAxisLabel(date: string, unit: AnalyticsUnit) {
  return unit === "month" ? monthYear(date) : dayMonth(date);
}

/** Nhãn đầy đủ của một nhóm (tooltip, bảng): ngày kèm thứ, tuần/tháng ghi cả đầu và cuối. */
export function trendFullLabel(date: string, last: string, unit: AnalyticsUnit) {
  if (unit === "day") return `${weekdayNames[new Date(`${date}T00:00:00Z`).getUTCDay()]}, ${formatDay(date)}`;
  if (unit === "week") return `Tuần ${dayMonth(date)} – ${dayMonth(last)}`;
  return `Tháng ${monthYear(date)}`;
}

/** "05/12/2026" từ YYYY-MM-DD. */
export function formatDay(date: string) {
  return `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;
}

const timeOfDay = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
/** "14:05:09" giờ Việt Nam. */
export function formatClock(value: string | Date | null | undefined) {
  if (!value) return "—";
  const time = new Date(value);
  return Number.isNaN(time.getTime()) ? "—" : timeOfDay.format(time);
}

const dateTime = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
export function formatDateTime(value: string | Date | null | undefined) {
  if (!value) return "—";
  const time = new Date(value);
  return Number.isNaN(time.getTime()) ? "—" : dateTime.format(time);
}

/** Ô CSV an toàn: bao nháy khi có dấu phẩy/nháy/xuống dòng và chặn công thức Excel (ô chữ bắt đầu bằng = + - @). Số giữ nguyên. */
export function csvCell(value: string | number | null | undefined) {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return String(value);
  const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Nội dung CSV (BOM để Excel đọc đúng tiếng Việt, xuống dòng CRLF). */
export function toCsv(header: string[], rows: Array<Array<string | number | null | undefined>>) {
  return `﻿${[header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

/** Tải một tệp CSV về máy từ dữ liệu đã có trong trình duyệt. */
export function downloadCsv(filename: string, header: string[], rows: Array<Array<string | number | null | undefined>>) {
  const url = URL.createObjectURL(new Blob([toCsv(header, rows)], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
