// Tên thiết bị cho nhật ký IP, ví dụ "Xiaomi 17T Pro · Android 16 · Chrome 158". Chỉ dùng ở máy chủ (bảng mã máy nặng vài trăm KB).
// Giới hạn do hãng đặt ra: Safari không cho biết đời iPhone/iPad (chỉ trình duyệt trong ứng dụng như Facebook gửi kèm), máy Mac không phân biệt được MacBook với iMac.
import { summarizeUserAgent } from "../shared/user-agent";
import models from "./device-models.json";

/** Mã máy Android (viết hoa) → tên thương mại; tạo lại bằng scripts/update-device-models.mjs. */
const androidModels: Record<string, string> = models;

const appleModels: Record<string, string> = {
  "iPhone11,2": "iPhone XS", "iPhone11,4": "iPhone XS Max", "iPhone11,6": "iPhone XS Max", "iPhone11,8": "iPhone XR",
  "iPhone12,1": "iPhone 11", "iPhone12,3": "iPhone 11 Pro", "iPhone12,5": "iPhone 11 Pro Max", "iPhone12,8": "iPhone SE (2020)",
  "iPhone13,1": "iPhone 12 mini", "iPhone13,2": "iPhone 12", "iPhone13,3": "iPhone 12 Pro", "iPhone13,4": "iPhone 12 Pro Max",
  "iPhone14,2": "iPhone 13 Pro", "iPhone14,3": "iPhone 13 Pro Max", "iPhone14,4": "iPhone 13 mini", "iPhone14,5": "iPhone 13", "iPhone14,6": "iPhone SE (2022)", "iPhone14,7": "iPhone 14", "iPhone14,8": "iPhone 14 Plus",
  "iPhone15,2": "iPhone 14 Pro", "iPhone15,3": "iPhone 14 Pro Max", "iPhone15,4": "iPhone 15", "iPhone15,5": "iPhone 15 Plus",
  "iPhone16,1": "iPhone 15 Pro", "iPhone16,2": "iPhone 15 Pro Max",
  "iPhone17,1": "iPhone 16 Pro", "iPhone17,2": "iPhone 16 Pro Max", "iPhone17,3": "iPhone 16", "iPhone17,4": "iPhone 16 Plus", "iPhone17,5": "iPhone 16e",
  "iPhone18,1": "iPhone 17 Pro", "iPhone18,2": "iPhone 17 Pro Max", "iPhone18,3": "iPhone 17", "iPhone18,4": "iPhone Air",
};

/** Mã máy nằm sẵn trong user agent: trình duyệt trong ứng dụng (Zalo, Facebook…) và trình duyệt Android đời cũ còn gửi; Chrome mới thay bằng "K". */
function modelFromUserAgent(userAgent: string) {
  const apple = userAgent.match(/\b(iPhone\d{1,2},\d{1,2})\b/)?.[1];
  if (apple) return apple;
  const android = userAgent.match(/Android [\d.]+; (?:[a-z]{2}[-_][a-z]{2}; )?([^;)]+?)(?: Build\/[^;)]*)?[;)]/i)?.[1]?.trim();
  return android && !/^(k|mobile|tablet|wv|[a-z]{2}[-_][a-z]{2})$/i.test(android) ? android : null;
}

type UserAgentSummary = ReturnType<typeof summarizeUserAgent>;
type DeviceFacts = { code: string | null; major: number; summary: UserAgentSummary & { os: string }; userAgent: string };

const joinParts = (...parts: (string | null)[]) => parts.filter(Boolean).join(" · ");

function androidDevice({ code, major, summary, userAgent }: DeviceFacts) {
  const fallback = summary.device === "Máy tính bảng" ? "Máy tính bảng Android" : "Điện thoại Android";
  const name = code ? androidModels[code.toUpperCase()] ?? `Android mã ${code}` : fallback;
  // "Android 10; K" là số giả Chrome gửi cho mọi máy, không hiển thị như phiên bản thật.
  const os = major ? `Android ${major}` : /Android 10; K\)/.test(userAgent) ? null : summary.os;
  return joinParts(name, os, summary.browser);
}

// Windows 11 vẫn tự xưng "Windows NT 10.0"; chỉ client hints (nền tảng từ 13 trở lên) mới phân biệt được.
function windowsName(major: number) {
  if (major >= 13) return "Máy tính Windows 11";
  return major > 0 ? "Máy tính Windows 10" : "Máy tính Windows";
}

// Theo hệ điều hành: tên máy (nếu biết), phiên bản hệ điều hành, trình duyệt.
const deviceByOs: Array<[(os: string) => boolean, (facts: DeviceFacts) => string]> = [
  [(os) => os.startsWith("Android"), androidDevice],
  [(os) => os.startsWith("iOS"), ({ code, summary }) => joinParts((code && appleModels[code]) || "iPhone", summary.os, summary.browser)],
  [(os) => os === "iPadOS", ({ summary }) => joinParts("iPad", summary.browser)],
  [(os) => os === "macOS", ({ major, summary }) => joinParts("Mac", major ? `macOS ${major}` : "macOS", summary.browser)],
  [(os) => os === "Windows", ({ major, summary }) => joinParts(windowsName(major), summary.browser)],
];

/**
 * `model` và `osVersion` do trình duyệt Chromium cung cấp qua User-Agent Client Hints (lượt ghi trước khi có tính năng này thì trống,
 * khi đó chỉ dựa vào user agent).
 */
export function describeVisitDevice(userAgent: string | null, model: string | null, osVersion: string | null) {
  const summary = summarizeUserAgent(userAgent);
  if (!userAgent || !summary.os) return summary.label;
  const facts: DeviceFacts = { code: model || modelFromUserAgent(userAgent), major: osVersion ? Number.parseInt(osVersion, 10) : 0, summary: { ...summary, os: summary.os }, userAgent };
  const describe = deviceByOs.find(([matches]) => matches(facts.summary.os))?.[1];
  return describe ? describe(facts) : joinParts(`${summary.device ?? "Máy tính"} ${summary.os}`, summary.browser);
}

/** Mã máy có tên chứa từ khóa, để tìm "Xiaomi" hay "Galaxy S24" ra được lượt chỉ lưu mã máy. */
export function modelCodesByName(search: string) {
  const keyword = search.trim().toLowerCase();
  if (keyword.length < 3) return [];
  return Object.entries(androidModels).filter(([, name]) => name.toLowerCase().includes(keyword)).map(([code]) => code);
}
