/** datetime-local expects local wall-clock time, not UTC ISO text. */
export function formatLocalDateTime(value: Date | string | null | undefined): string {
  if (value == null) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${String(date.getFullYear()).padStart(4, "0")}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const displayFormatter = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Asia/Ho_Chi_Minh" });

/** Ngày giờ để đọc: "19/10/2026 22:15" (ngày trước, năm đủ 4 số). Luôn theo giờ Việt Nam để máy chủ (UTC) và trình duyệt vẽ ra cùng một chữ. */
export function formatDisplayDateTime(value: Date | string | null | undefined): string {
  if (value == null) return "";
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? displayFormatter.format(date).replace(",", "") : "";
}
