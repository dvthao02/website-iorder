// Sự kiện chuyển đổi gửi tới Google Analytics 4 (nếu có mã đo lường) và Umami (nếu đang chạy) — một chỗ duy nhất, không gắn tay từng nút.
// Không bao giờ gửi dữ liệu cá nhân: không tên, số điện thoại, email, nội dung lời nhắn hay chuỗi truy vấn của URL.
// Tham số chỉ gồm đường dẫn trang (không query), cách liên hệ và tên biểu mẫu, đều lấy từ danh sách cố định bên dưới.

export type AnalyticsEventName = "contact_click" | "generate_lead" | "pricing_click" | "trial_signup_click";
export type ContactMethod = "phone" | "email" | "zalo" | "messenger" | "contact_page";
export type LeadFormName = "lead_form" | "consult_popup" | "equipment_inquiry";
export type AnalyticsParams = { page_path?: string; method?: ContactMethod; form_name?: LeadFormName; link_domain?: string };

type AnalyticsWindow = Window & {
  gtag?: (command: "event", name: string, params: Record<string, string>) => void;
  umami?: { track?: (name: string, data?: Record<string, string>) => void };
};

const allowedKeys = ["page_path", "method", "form_name", "link_domain"] as const;

/** Giữ đúng các khóa cho phép, giá trị là chữ ngắn; đường dẫn bỏ query và hash. */
/** Mã đo lường GA4 hợp lệ (G-XXXXXXX). Kiểm tra trước khi chèn vào script để không ai chèn được mã lạ qua cấu hình. Dùng được cả ở máy chủ (layout) lẫn trình duyệt. */
export function isGaMeasurementId(value: string | null | undefined): value is string {
  return typeof value === "string" && /^G-[A-Z0-9]{4,16}$/.test(value);
}

export function sanitizeAnalyticsParams(params: AnalyticsParams): Record<string, string> {
  const result: Record<string, string> = {};
  for (const key of allowedKeys) {
    const value = params[key];
    if (typeof value !== "string" || !value) continue;
    result[key] = (key === "page_path" ? value.split(/[?#]/)[0] ?? "" : value).slice(0, 120);
  }
  return result;
}

export function trackEvent(name: AnalyticsEventName, params: AnalyticsParams = {}) {
  if (typeof window === "undefined") return;
  const target = window as AnalyticsWindow;
  const safe = sanitizeAnalyticsParams({ page_path: window.location.pathname, ...params });
  try { target.gtag?.("event", name, safe); } catch { /* Số liệu phụ: lỗi gửi không được ảnh hưởng trang. */ }
  try { target.umami?.track?.(name, safe); } catch { /* như trên */ }
}

const messengerHosts = /(^|\.)(m\.me|messenger\.com)$/;

/**
 * Phân loại một liên kết khách vừa bấm. `trialUrl` là liên kết "Dùng thử" đặt ở CMS › Liên kết ngoài.
 * Trả null với liên kết thường (không phải chuyển đổi).
 */
export function classifyLinkClick(href: string, currentOrigin: string, trialUrl?: string | null): { name: AnalyticsEventName; params: AnalyticsParams } | null {
  const raw = href.trim();
  if (/^tel:/i.test(raw)) return { name: "contact_click", params: { method: "phone" } };
  if (/^mailto:/i.test(raw)) return { name: "contact_click", params: { method: "email" } };
  let url: URL;
  try { url = new URL(raw, currentOrigin); } catch { return null; }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  const host = url.hostname.toLowerCase();
  if (host === "zalo.me" || host.endsWith(".zalo.me")) return { name: "contact_click", params: { method: "zalo", link_domain: host } };
  if (messengerHosts.test(host)) return { name: "contact_click", params: { method: "messenger", link_domain: host } };
  const trial = trialUrl ? safeUrl(trialUrl, currentOrigin) : null;
  if ((trial && trial.origin === url.origin && trial.pathname === url.pathname) || /\/register-trial\/?$/i.test(url.pathname)) return { name: "trial_signup_click", params: { link_domain: host } };
  if (url.hash.toLowerCase() === "#bang-gia") return { name: "pricing_click", params: {} };
  if (url.origin === currentOrigin && /^\/contact\/?$/i.test(url.pathname)) return { name: "contact_click", params: { method: "contact_page" } };
  return null;
}

function safeUrl(value: string, base: string) {
  try { return new URL(value, base); } catch { return null; }
}
