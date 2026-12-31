import { z } from "zod";

import { dashboardRanges } from "../dashboard/dashboard-range";
import { expectedVersionSchema } from "../shared/content-version";
import { parseExternalHttpsUrl } from "../shared/external-url";

// Smart QR: một mã QR in ra mang địa chỉ cố định /qr/<slug> của website; website chuyển khách tới kho ứng dụng đúng với hệ điều hành.
// Đích lưu trong database nên đổi được bất cứ lúc nào mà không phải in lại mã. File này không dùng API của Node để CMS (trình duyệt) import được.

/** Đoạn đầu của địa chỉ trung gian; đổi nó là làm hỏng mọi mã đã in. */
export const smartQrPathPrefix = "/qr";
export const smartQrPublicPath = (slug: string) => `${smartQrPathPrefix}/${slug}`;

export const smartQrSlugMaxLength = 60;
export const smartQrSlugSchema = z.string().trim().max(smartQrSlugMaxLength).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug chỉ gồm chữ thường không dấu, số và dấu gạch ngang giữa các từ.");

// --- Đường dẫn đích

/**
 * Địa chỉ đích đã chuẩn hóa, hoặc null khi không an toàn. Chỉ nhận https có tên máy chủ thật, không kèm tài khoản; javascript:, data:, intent:, http: đều bị loại.
 * Dùng cả khi lưu lẫn khi chuyển hướng (dữ liệu sửa tay trong database cũng không đưa khách đi sai chỗ).
 */
export function safeSmartQrUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try { return parseExternalHttpsUrl(value).toString(); } catch { return null; }
}

// Cột trong database rộng 2.000 ký tự; chữ có dấu trong link dài ra khi mã hóa phần trăm.
const maxStoredUrlLength = 2_000;
const destinationSchema = z.string().trim().superRefine((value, context) => {
  const url = safeSmartQrUrl(value);
  if (!url) context.addIssue({ code: "custom", message: value ? "Nhập link đầy đủ bắt đầu bằng https://, không kèm tài khoản và dài tối đa 1.000 ký tự." : "Nhập link đầy đủ bắt đầu bằng https://." });
  else if (url.length > maxStoredUrlLength) context.addIssue({ code: "custom", message: "Link quá dài. Hãy dùng link ngắn hơn." });
}).transform((value) => safeSmartQrUrl(value) ?? value);
const optionalDestinationSchema = z.union([z.null(), z.literal("").transform(() => null), destinationSchema]);

const bareHost = (host: string) => host.toLowerCase().replace(/^www\./, "");
/** Đích trỏ lại một Smart QR của chính website sẽ tạo vòng lặp chuyển hướng. */
export function pointsToSmartQr(url: string | null, siteUrl: string | null): boolean {
  if (!url || !siteUrl) return false;
  try {
    const target = new URL(url);
    return bareHost(target.host) === bareHost(new URL(siteUrl).host) && new RegExp(`^${smartQrPathPrefix}(?:/|$)`, "i").test(target.pathname);
  } catch { return false; }
}

const storeHosts = { android: ["play.google.com"], ios: ["apps.apple.com", "itunes.apple.com"] } as const;
/** Lời nhắc (không chặn lưu) khi link không phải kho ứng dụng chính thức, thường là dán nhầm ô. */
export function smartQrStoreHint(platform: keyof typeof storeHosts, value: string): string | null {
  const url = safeSmartQrUrl(value);
  if (!url || (storeHosts[platform] as readonly string[]).includes(new URL(url).hostname)) return null;
  return platform === "android" ? "Link này không thuộc Google Play. Vẫn lưu được nếu đúng ý bạn." : "Link này không thuộc App Store. Vẫn lưu được nếu đúng ý bạn.";
}

// --- Kiểu hiển thị của mã

export const smartQrSizeRange = { min: 256, max: 4096 } as const;
export const smartQrMarginMax = 10;
/** Chuẩn QR yêu cầu khoảng trắng 4 ô; ít hơn thì chỉ an toàn khi nền xung quanh cũng sáng. */
export const smartQrRecommendedMargin = 4;
export const smartQrMinContrast = 4;

const colorSchema = z.string().trim().toLowerCase().regex(/^#[0-9a-f]{6}$/, "Màu có dạng #rrggbb, ví dụ #0d5fc7.");

function luminance(color: string) {
  const [red, green, blue] = [1, 3, 5].map((start) => {
    const channel = Number.parseInt(color.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** Vì sao cặp màu khó quét, null khi dùng được. Nhiều máy quét không đọc được mã sáng trên nền tối. */
export function smartQrColorProblem(foreground: string, background: string): string | null {
  const [dark, light] = [luminance(foreground), luminance(background)];
  if (dark >= light) return "Màu mã phải đậm hơn màu nền, nếu không nhiều điện thoại không quét được.";
  return (light + 0.05) / (dark + 0.05) < smartQrMinContrast ? "Màu mã và màu nền quá gần nhau nên khó quét. Hãy chọn màu mã đậm hơn hoặc nền sáng hơn." : null;
}

export const smartQrStyleSchema = z.object({
  size: z.number().int().min(smartQrSizeRange.min).max(smartQrSizeRange.max),
  margin: z.number().int().min(0).max(smartQrMarginMax),
  foreground: colorSchema,
  background: colorSchema,
}).strict();
export type SmartQrStyle = z.infer<typeof smartQrStyleSchema>;
export const defaultSmartQrStyle: SmartQrStyle = { size: 1024, margin: smartQrRecommendedMargin, foreground: "#000000", background: "#ffffff" };

const styleInputSchema = smartQrStyleSchema.superRefine((style, context) => {
  const problem = smartQrColorProblem(style.foreground, style.background);
  if (problem) context.addIssue({ code: "custom", path: ["foreground"], message: problem });
});

// --- Tạo và sửa

const editableFields = {
  name: z.string().trim().min(1).max(120),
  androidUrl: optionalDestinationSchema,
  iosUrl: optionalDestinationSchema,
  defaultUrl: destinationSchema,
  isEnabled: z.boolean(),
  logoMediaId: z.string().uuid().nullable(),
  style: styleInputSchema,
};
export const smartQrCreateSchema = z.object({ ...editableFields, slug: smartQrSlugSchema }).strict();
/** Không có slug: mã đã in mang slug này nên máy chủ không cho đổi sau khi tạo. */
export const smartQrUpdateSchema = z.object({ expectedVersion: expectedVersionSchema, values: z.object(editableFields).strict() }).strict();
export type SmartQrCreate = z.infer<typeof smartQrCreateSchema>;
export type SmartQrValues = z.infer<typeof smartQrUpdateSchema>["values"];

export const smartQrSchema = z.object({
  id: z.string().uuid(), name: z.string(), slug: z.string(),
  androidUrl: z.string().nullable(), iosUrl: z.string().nullable(), defaultUrl: z.string(),
  isEnabled: z.boolean(), logoMediaId: z.string().uuid().nullable(), logoUrl: z.string().nullable(), style: smartQrStyleSchema,
  version: z.number().int().nonnegative(), createdAt: z.string(), updatedAt: z.string(),
  /** Tổng lượt quét từ khi tạo. */
  scans: z.number().int().nonnegative(),
});
export type SmartQr = z.infer<typeof smartQrSchema>;

// --- Lượt quét

export const smartQrSystems = ["android", "ios", "ipados", "windows", "macos", "linux", "chromeos", "other"] as const;
export type SmartQrSystem = (typeof smartQrSystems)[number];
export const smartQrDevices = ["phone", "tablet", "desktop", "other"] as const;
export type SmartQrDevice = (typeof smartQrDevices)[number];
export const smartQrSystemLabels: Record<SmartQrSystem, string> = { android: "Android", ios: "iOS (iPhone)", ipados: "iPadOS (iPad)", windows: "Windows", macos: "macOS", linux: "Linux", chromeos: "ChromeOS", other: "Không xác định" };
export const smartQrDeviceLabels: Record<SmartQrDevice, string> = { phone: "Điện thoại", tablet: "Máy tính bảng", desktop: "Máy tính", other: "Không xác định" };

const count = z.number().int().nonnegative();
export const smartQrStatsSchema = z.object({
  days: z.union([z.literal(dashboardRanges[0]), z.literal(dashboardRanges[1]), z.literal(dashboardRanges[2])]),
  /** Lượt trong khoảng đang xem và trong khoảng liền trước cùng độ dài. */
  total: count, previous: count,
  /** Đủ mọi ngày trong khoảng, ngày không có lượt nào là 0. */
  daily: z.array(z.object({ date: z.string(), scans: count })),
  /** 24 số, theo giờ Việt Nam. */
  hourly: z.array(count).length(24),
  systems: z.array(z.object({ key: z.enum(smartQrSystems), scans: count })),
  devices: z.array(z.object({ key: z.enum(smartQrDevices), scans: count })),
});
export type SmartQrStats = z.infer<typeof smartQrStatsSchema>;

// --- Website hỏi Backend mỗi lần quét

/** Trả lời của trang dò iPad: Safari trên iPad tự xưng là máy Mac, chỉ trình duyệt mới biết có màn hình cảm ứng. */
export const smartQrHintSchema = z.enum(["ipad", "mac"]);
export type SmartQrHint = z.infer<typeof smartQrHintSchema>;
export const smartQrHintParam = "device";

export const smartQrResolveRequestSchema = z.object({
  slug: smartQrSlugSchema, userAgent: z.string().max(1_000), hint: smartQrHintSchema.nullable(),
  /** false khi trình duyệt chỉ tải trước hoặc hỏi HEAD: vẫn trả đích nhưng không tính lượt. */
  countScan: z.boolean(),
}).strict();
export const smartQrResolutionSchema = z.discriminatedUnion("outcome", [
  z.object({ outcome: z.literal("redirect"), location: z.string().url() }),
  /** Chưa phân biệt được iPad với máy Mac: website trả trang dò rồi hỏi lại kèm `hint`. */
  z.object({ outcome: z.literal("detect") }),
  z.object({ outcome: z.literal("not_found") }),
  z.object({ outcome: z.literal("disabled") }),
  z.object({ outcome: z.literal("unconfigured") }),
]);
export type SmartQrResolution = z.infer<typeof smartQrResolutionSchema>;
