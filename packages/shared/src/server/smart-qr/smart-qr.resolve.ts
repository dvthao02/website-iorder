import { safeSmartQrUrl, type SmartQrDevice, type SmartQrHint, type SmartQrResolution, type SmartQrSystem } from "./smart-qr.contract";

// Nhận diện thiết bị từ User-Agent và chọn đích cho một lượt quét. Hàm thuần, không đụng DB.

export type SmartQrClient = {
  platform: "android" | "ios" | "other";
  system: SmartQrSystem;
  device: SmartQrDevice;
  /** Tự xưng là máy Mac nhưng có thể là iPad: cần hỏi thêm trình duyệt. */
  maybeIpad: boolean;
};

const ipad: SmartQrClient = { platform: "ios", system: "ipados", device: "tablet", maybeIpad: false };
const mac: SmartQrClient = { platform: "other", system: "macos", device: "desktop", maybeIpad: false };

/**
 * Từ iPadOS 13, trình duyệt trên iPad mặc định gửi User-Agent của máy Mac. Chrome, Firefox, Edge… và trình duyệt trong ứng dụng trên iPad vẫn để lộ dấu riêng của bản iOS;
 * Safari thì giống hệt Safari trên Mac nên chỉ đánh dấu "có thể là iPad". Trình duyệt Mac không dùng lõi Safari (Chrome, Firefox, Edge) chắc chắn là máy Mac.
 */
function macLike(userAgent: string, hint: SmartQrHint | null): SmartQrClient {
  if (/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|DuckDuckGo\/\d+ Mobile|FBAN|FBAV|FB_IAB|Instagram|Zalo|Line\/|MicroMessenger.*Mobile|Mobile\//i.test(userAgent)) return ipad;
  if (/Chrome\/|Chromium\/|Firefox\/|Edg\/|OPR\//.test(userAgent)) return mac;
  if (hint === "ipad") return ipad;
  return { ...mac, maybeIpad: hint === null };
}

export function detectSmartQrClient(userAgent: string, hint: SmartQrHint | null = null): SmartQrClient {
  // Windows Phone tự xưng kèm cả "Android" và "iPhone": xét Windows trước.
  if (/Windows/i.test(userAgent)) return { platform: "other", system: "windows", device: /Windows Phone/i.test(userAgent) ? "phone" : "desktop", maybeIpad: false };
  if (/iPhone|iPod/i.test(userAgent)) return { platform: "ios", system: "ios", device: "phone", maybeIpad: false };
  if (/iPad/i.test(userAgent)) return ipad;
  // Theo quy ước của Google, trình duyệt Android trên điện thoại luôn có chữ "Mobile", trên máy tính bảng thì không.
  if (/Android/i.test(userAgent)) return { platform: "android", system: "android", device: /Mobile/i.test(userAgent) ? "phone" : "tablet", maybeIpad: false };
  if (/Macintosh|Mac OS X/i.test(userAgent)) return macLike(userAgent, hint);
  if (/CrOS/.test(userAgent)) return { platform: "other", system: "chromeos", device: "desktop", maybeIpad: false };
  if (/Linux|X11/i.test(userAgent)) return { platform: "other", system: "linux", device: "desktop", maybeIpad: false };
  return { platform: "other", system: "other", device: "other", maybeIpad: false };
}

export type SmartQrTarget = { isEnabled: boolean; androidUrl: string | null; iosUrl: string | null; defaultUrl: string | null };

/** Đích của một lượt quét. Thiết bị chưa có link riêng thì dùng URL mặc định; link hỏng trong database coi như chưa cấu hình. */
export function resolveSmartQr(target: SmartQrTarget | null, client: SmartQrClient): SmartQrResolution {
  if (!target) return { outcome: "not_found" };
  if (!target.isEnabled) return { outcome: "disabled" };
  const fallback = safeSmartQrUrl(target.defaultUrl);
  const ios = safeSmartQrUrl(target.iosUrl);
  // Chỉ bắt máy Mac đi thêm một bước dò khi iPad thật sự có đích khác.
  if (client.maybeIpad && ios && ios !== fallback) return { outcome: "detect" };
  const own = client.platform === "android" ? safeSmartQrUrl(target.androidUrl) : client.platform === "ios" ? ios : null;
  const location = own ?? fallback;
  return location ? { outcome: "redirect", location } : { outcome: "unconfigured" };
}
