import type { AnalyticsVisitor } from "@iorder/shared/server/analytics/analytics.service";

import { analyticsPageLabel, type AnalyticsPageTitles } from "./analytics-page-label";

// Chữ hiển thị cho giá trị thô của Umami ở trang Thống kê truy cập (mã quốc gia "VN", "desktop", nguồn rỗng…).

const deviceLabels: Record<string, string> = { desktop: "Máy tính", laptop: "Laptop", mobile: "Điện thoại", tablet: "Máy tính bảng" };
const regionNames = typeof Intl.DisplayNames === "function" ? new Intl.DisplayNames(["vi"], { type: "region" }) : null;

/** Tên tiếng Việt của quốc gia theo mã ISO ("VN" → "Việt Nam"); mã lạ giữ nguyên. */
export function countryLabel(code: string | null | undefined) {
  if (!code) return "Không xác định";
  try { return regionNames?.of(code.toUpperCase()) ?? code; } catch { return code; }
}

// Tên trình duyệt Umami trả (theo thư viện nhận diện user agent) → tên người đọc hiểu. Trình duyệt mở ngay trong ứng dụng (Zalo, Facebook…) là "webview": "ios-webview" trên iOS, "chromium-webview" trên Android.
const browserLabels: Record<string, string> = {
  chrome: "Chrome", crios: "Chrome (iOS)", firefox: "Firefox", fxios: "Firefox (iOS)", safari: "Safari", ios: "Safari (iOS)", "ios-webview": "Trong ứng dụng (iOS)",
  "edge-chromium": "Edge", edge: "Edge", "edge-ios": "Edge (iOS)", "edge-chromium-ios": "Edge (iOS)", samsung: "Samsung Internet", opera: "Opera", "opera-mini": "Opera Mini", facebook: "Facebook", instagram: "Instagram",
  "chromium-webview": "Trong ứng dụng (Android)", silk: "Silk", yandexbrowser: "Yandex", searchbot: "Công cụ tìm kiếm", crawler: "Trình thu thập", ie: "Internet Explorer",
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

export type DonutSlice = { key: string; label: string; value: number; /** Ô màu 1–6 của bảng màu biểu đồ; 0 là "Khác" (xám). */ slot: number };

// Màu theo đối tượng chứ không theo thứ hạng: thiết bị/hệ điều hành/trình duyệt quen thuộc luôn giữ một màu dù nhóm kia thêm bớt.
export const deviceSlots: Record<string, number> = { mobile: 1, laptop: 2, desktop: 3, tablet: 4 };
export const systemSlots: Record<string, number> = { ios: 1, "android os": 2, "windows 10": 3, "windows 11": 3, "mac os": 4, linux: 5 };
export const browserSlots: Record<string, number> = { chrome: 1, "ios-webview": 2, ios: 3, crios: 4, "chromium-webview": 5, firefox: 6 };

const maxDonutSlices = 6;

/**
 * Chia nhóm số liệu thành các phần của biểu đồ tròn: giữ tối đa 5 mục lớn nhất, phần còn lại gộp thành "Khác" (không bao giờ sinh thêm màu).
 * Mục có trong `preferred` giữ đúng ô màu của nó; mục còn lại lấy ô màu trống đầu tiên theo thứ tự.
 */
export function donutSlices(items: Array<{ value: string; visitors: number }>, label: (value: string) => string, preferred: Record<string, number> = {}): DonutSlice[] {
  const sorted = items.filter((item) => item.visitors > 0).sort((a, b) => b.visitors - a.visitors);
  const head = sorted.length > maxDonutSlices ? sorted.slice(0, maxDonutSlices - 1) : sorted;
  const rest = sorted.slice(head.length);
  const used = new Set<number>();
  const slots = head.map((item) => { const slot = preferred[item.value.toLowerCase()]; if (slot && !used.has(slot)) { used.add(slot); return slot; } return 0; });
  const free = Array.from({ length: maxDonutSlices }, (_, index) => index + 1).filter((slot) => !used.has(slot));
  const slices: DonutSlice[] = head.map((item, index) => ({ key: item.value || "(trống)", label: label(item.value), value: item.visitors, slot: slots[index] || free.shift() || 0 }));
  const other = rest.reduce((sum, item) => sum + item.visitors, 0);
  if (other > 0) slices.push({ key: "(khác)", label: "Khác", value: other, slot: 0 });
  return slices;
}

export type BreakdownKind = "page" | "referrer" | "country" | "channel" | "raw";

const channelLabels: Record<string, string> = {
  direct: "Truy cập trực tiếp", organicSearch: "Tìm kiếm tự nhiên", paidSearch: "Tìm kiếm trả phí", organicSocial: "Mạng xã hội", paidSocial: "Mạng xã hội trả phí",
  referral: "Trang giới thiệu", email: "Email", display: "Quảng cáo hiển thị", affiliate: "Tiếp thị liên kết", sms: "Tin nhắn", organicVideo: "Video", paidVideo: "Video trả phí", organicShopping: "Mua sắm", paidShopping: "Mua sắm trả phí",
};

export function breakdownLabel(kind: BreakdownKind, value: string, titles?: AnalyticsPageTitles) {
  switch (kind) {
    case "page": return analyticsPageLabel(value, titles);
    case "referrer": return referrerLabel(value);
    case "country": return countryLabel(value);
    case "channel": return channelLabels[value] ?? (value || "Không xác định");
    default: return value || "Không xác định";
  }
}
