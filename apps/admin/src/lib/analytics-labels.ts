import type { AnalyticsVisitor } from "@iorder/shared/server/analytics/analytics.service";

// Chữ hiển thị cho giá trị thô của Umami ở trang Thống kê truy cập (mã quốc gia "VN", "desktop", nguồn rỗng…).

const deviceLabels: Record<string, string> = { desktop: "Máy tính", laptop: "Laptop", mobile: "Điện thoại", tablet: "Máy tính bảng" };
const regionNames = typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames(["vi"], { type: "region" }) : null;

/** Tên tiếng Việt của quốc gia theo mã ISO ("VN" → "Việt Nam"); mã lạ giữ nguyên. */
export function countryLabel(code: string | null | undefined) {
  if (!code) return "Không xác định";
  try { return regionNames?.of(code.toUpperCase()) ?? code; } catch { return code; }
}

// Tên trình duyệt Umami trả (theo thư viện nhận diện user agent) → tên người đọc hiểu. Trình duyệt trong ứng dụng (Zalo, Facebook…) trên iOS đều là "ios-webview".
const browserLabels: Record<string, string> = {
  chrome: "Chrome", crios: "Chrome (iOS)", firefox: "Firefox", fxios: "Firefox (iOS)", safari: "Safari", ios: "Safari (iOS)", "ios-webview": "Trình duyệt trong ứng dụng (iOS)",
  "edge-chromium": "Edge", edge: "Edge", "edge-ios": "Edge (iOS)", "edge-chromium-ios": "Edge (iOS)", samsung: "Samsung Internet", opera: "Opera", "opera-mini": "Opera Mini", facebook: "Facebook", instagram: "Instagram",
  "chromium-webview": "Trình duyệt trong ứng dụng (Android)", silk: "Silk", yandexbrowser: "Yandex", searchbot: "Công cụ tìm kiếm", crawler: "Trình thu thập", ie: "Internet Explorer",
};

export function browserLabel(value: string) {
  if (!value) return "Không xác định";
  return browserLabels[value.toLowerCase()] ?? value;
}

export function deviceLabel(value: string | null | undefined) {
  if (!value) return "Không xác định";
  return deviceLabels[value.toLowerCase()] ?? value;
}

/** Nguồn truy cập: rỗng là gõ thẳng địa chỉ, dùng dấu trang hoặc ứng dụng không gửi thông tin nguồn. */
export function referrerLabel(value: string) {
  return value ? value.replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "") : "Truy cập trực tiếp";
}

/** "Thành phố, Quốc gia" của một người truy cập; thiếu thành phố thì chỉ quốc gia. */
export function visitorPlace(visitor: Pick<AnalyticsVisitor, "city" | "country">) {
  if (!visitor.country && !visitor.city) return "Không xác định";
  return [visitor.city, visitor.country ? countryLabel(visitor.country) : null].filter(Boolean).join(", ");
}

const visitTimeFormat = new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** Giờ Việt Nam dạng "27/11 14:05" (cố định múi giờ, không phụ thuộc máy chủ). */
export function visitTime(value: string | Date | null) {
  if (!value) return "—";
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return "—";
  const parts = Object.fromEntries(visitTimeFormat.formatToParts(time).map((part) => [part.type, part.value]));
  return `${parts.day}/${parts.month} ${parts.hour}:${parts.minute}`;
}
