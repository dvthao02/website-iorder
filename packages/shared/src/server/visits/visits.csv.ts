import { summarizeUserAgent } from "../shared/user-agent";
import type { VisitorVisitItem } from "./visits.contract";

const columns = ["Địa chỉ IP", "Quốc gia", "Thiết bị", "Nguồn", "Trang vào", "Trang cuối", "Số trang xem", "Bắt đầu", "Lần cuối"];
const dateParts = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Ho_Chi_Minh" });
// "2026-10-17 10:00" theo giờ Việt Nam: Excel nhận là ngày giờ và sắp xếp đúng.
function dateTime(date: Date) {
  const part = Object.fromEntries(dateParts.formatToParts(date).map(({ type, value }) => [type, value]));
  return `${part.year}-${part.month}-${part.day} ${part.hour}:${part.minute}`;
}

// Ô bắt đầu bằng = + - @ (kể cả sau khoảng trắng/tab) bị Excel hiểu là công thức: thêm dấu ' để chỉ hiển thị như chữ.
function cell(value: string | null) {
  if (!value) return "";
  const safe = /^[\s]*[=+\-@]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** Nhật ký IP dạng CSV cho Excel: có BOM để mở đúng tiếng Việt, xuống dòng CRLF, giờ Việt Nam. */
export function visitsToCsv(rows: readonly VisitorVisitItem[]) {
  const lines = [columns.join(","), ...rows.map((visit) => [
    visit.ipAddress, visit.country, summarizeUserAgent(visit.userAgent).label, visit.referrerHost ?? "Trực tiếp", visit.entryPath, visit.lastPath, String(visit.pageViews), dateTime(visit.startedAt), dateTime(visit.lastSeenAt),
  ].map(cell).join(","))];
  return `﻿${lines.join("\r\n")}\r\n`;
}
