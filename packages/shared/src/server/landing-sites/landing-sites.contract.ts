import { z } from "zod";

import { fixedWebsitePages } from "../pages/pages.contract";
import { expectedVersionSchema } from "../shared/content-version";
import { legacyPaths } from "../shared/legacy-paths";

// Landing page chạy tên miền riêng (ví dụ ProEVC ở proevc.vn): người vận hành tải mã nguồn tĩnh (HTML/CSS/JS/ảnh/phông) lên CMS, website iOrder nhận
// yêu cầu theo tên miền rồi trả đúng tệp của landing đó. Không chạy mã phía máy chủ. File này không dùng API của Node để CMS (trình duyệt) import được.

/** Một tệp tải lên tối đa 8 MB: mỗi yêu cầu qua proxy của Next chỉ được đệm 10 MB, tệp to hơn bị cắt cụt. */
export const landingMaxFileBytes = 8 * 1024 * 1024;
export const landingMaxFiles = 1_000;
export const landingMaxTotalBytes = 200 * 1024 * 1024;
export const landingMaxTextBytes = 1024 * 1024;
export const landingMaxPathLength = 300;

/** Đường dẫn website tự trả lời để CMS nhận ra tên miền đã trỏ đúng về máy chủ này. */
export const landingMarkerPath = "/.well-known/iorder-landing";
export const landingMarker = (siteId: string) => `iorder-landing:${siteId}`;

const contentTypes: Record<string, string> = {
  html: "text/html; charset=utf-8", htm: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8",
  json: "application/json; charset=utf-8", map: "application/json; charset=utf-8", webmanifest: "application/manifest+json; charset=utf-8",
  txt: "text/plain; charset=utf-8", xml: "application/xml; charset=utf-8", csv: "text/csv; charset=utf-8", vtt: "text/vtt; charset=utf-8", svg: "image/svg+xml",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", avif: "image/avif", gif: "image/gif", ico: "image/x-icon",
  woff: "font/woff", woff2: "font/woff2", ttf: "font/ttf", otf: "font/otf", eot: "application/vnd.ms-fontobject",
  mp4: "video/mp4", webm: "video/webm", mp3: "audio/mpeg", ogg: "audio/ogg", pdf: "application/pdf", wasm: "application/wasm", glb: "model/gltf-binary",
};
const textExtensions = new Set(["html", "htm", "css", "js", "mjs", "json", "webmanifest", "txt", "xml", "csv", "vtt", "svg"]);

const extensionOf = (path: string) => /\.([a-z0-9]+)$/i.exec(path)?.[1]?.toLowerCase() ?? "";
/** Kiểu nội dung theo đuôi tệp; undefined là loại tệp không nhận. */
export const landingContentType = (path: string): string | undefined => Object.hasOwn(contentTypes, extensionOf(path)) ? contentTypes[extensionOf(path)] : undefined;
export const isLandingTextFile = (path: string) => textExtensions.has(extensionOf(path));
export const landingAcceptExtensions = Object.keys(contentTypes).map((extension) => `.${extension}`);

export type LandingPathProblem = "ignored" | "unsafe" | "reserved" | "type";
/**
 * Đường dẫn tệp trong landing: "assets/app.css". Tệp ẩn, __MACOSX, node_modules bỏ qua lặng lẽ ("ignored"); đường dẫn thoát thư mục hay có ký tự không
 * dùng được trong URL bị từ chối; `_next/` là thư mục tài nguyên của chính website iOrder nên tên miền landing không phục vụ được.
 */
export function readLandingPath(raw: string): { path: string } | { problem: LandingPathProblem } {
  const path = raw.normalize("NFC").replaceAll("\\", "/").replace(/^(?:\.?\/)+/, "");
  const parts = path.split("/");
  if (parts.some((part) => part === "..")) return { problem: "unsafe" };
  const name = parts.at(-1) ?? "";
  if (!name || parts.some((part) => part === "__MACOSX" || part === "node_modules") || /^(?:thumbs\.db|desktop\.ini)$/i.test(name)) return { problem: "ignored" };
  if (parts.some((part, index) => part.startsWith(".") && !(index === 0 && part === ".well-known"))) return { problem: "ignored" };
  if (path.length > landingMaxPathLength || parts.some((part) => !part || part !== part.trim()) || /[\u0000-\u001f\u007f<>:"|?*#%]/.test(path)) return { problem: "unsafe" };
  if (parts[0] === "_next" || `/${path}` === landingMarkerPath) return { problem: "reserved" };
  return landingContentType(path) ? { path } : { problem: "type" };
}

export const landingPathProblemText: Record<LandingPathProblem, string> = {
  ignored: "tệp ẩn hoặc tệp hệ thống, không cần đưa lên",
  unsafe: "đường dẫn có ký tự không dùng được trong địa chỉ web (? # % : * …)",
  reserved: "thư mục _next là tài nguyên của website iOrder; hãy xuất mã nguồn ra HTML tĩnh dùng tên thư mục khác",
  type: "loại tệp không hỗ trợ (chỉ nhận mã nguồn tĩnh: HTML, CSS, JS, ảnh, phông chữ, video, PDF)",
};

/** Thư mục bao ngoài chung của mọi tệp ("proevc-v2/index.html", "proevc-v2/css/a.css" → "proevc-v2/"); đã có index.html ở gốc thì không bỏ gì. */
export function landingCommonRoot(paths: readonly string[]): string {
  let root = "";
  for (;;) {
    const rest = paths.map((path) => path.slice(root.length));
    if (!rest.length || rest.includes("index.html")) return root;
    const first = rest[0].split("/")[0];
    if (!rest.every((path) => path.startsWith(`${first}/`))) return rest.some((path) => path.endsWith("/index.html")) ? root : "";
    root += `${first}/`;
  }
}

export const landingFilePathSchema = z.string().min(1).max(landingMaxPathLength).refine((path) => { const read = readLandingPath(path); return "path" in read && read.path === path; }, "Đường dẫn tệp không hợp lệ.");
export const landingShaSchema = z.string().regex(/^[0-9a-f]{64}$/);
export const landingFileSchema = z.object({ path: landingFilePathSchema, sha256: landingShaSchema, size: z.number().int().nonnegative() });
export type LandingFile = z.infer<typeof landingFileSchema>;
export const landingFilesSchema = z.array(landingFileSchema).max(landingMaxFiles);

// --- Tên miền

const domainPattern = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;
/** Đưa nội dung người vận hành dán vào (https://www.ProEVC.vn/) về tên miền gốc "proevc.vn". */
export const cleanLandingDomain = (raw: string) => raw.trim().toLowerCase().replace(/^[a-z]+:\/\//, "").replace(/[/?#:].*$/, "").replace(/\.$/, "").replace(/^www\./, "");
export const landingDomainSchema = z.string().max(300).transform(cleanLandingDomain).pipe(z.union([z.literal(""), z.string().regex(domainPattern, "Tên miền chưa đúng, ví dụ proevc.vn.")])).transform((value) => value || null);

const bareHost = (host: string) => cleanLandingDomain(host);
/** Tên miền của landing không được là tên miền đang chạy website iOrder, CMS hay tên miền phụ của website. */
export function landingDomainProblem(domain: string | null, taken: readonly (string | null | undefined)[]): string | null {
  if (!domain) return null;
  return taken.some((host) => host && bareHost(host) === domain) ? `Tên miền ${domain} đang dùng cho website iOrder hoặc CMS. Hãy dùng tên miền khác.` : null;
}

// --- Chuyển hướng

// Địa chỉ đầu tiên đang dùng trên website iOrder.vn: đường dẫn vào landing (/proevc) không được trùng, nếu không trang đó biến mất.
const reservedSegments = new Set([
  "admin", "api", "author", "cms-preview", "dang-nhap", "favicon", "feed", "icon", "apple-icon", "indexnow", "landing-host", "landing-preview", "llms", "login", "manifest", "media", "news", "og", "pages", "products", "qr", "robots", "sitemap", "stats", "support",
  ...fixedWebsitePages.map((page) => page.publicPath.split("/")[1]), ...legacyPaths.map(([path]) => path.split("/")[1]),
].filter(Boolean));
export const isReservedWebsiteSegment = (segment: string) => reservedSegments.has(segment);

export const landingEntryPathSchema = z.string().trim().toLowerCase().transform((value) => `/${value.replace(/^\/+|\/+$/g, "")}`)
  .refine((value) => /^\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 80, "Đường dẫn trên iorder.vn chỉ gồm chữ thường không dấu, số và dấu gạch ngang, ví dụ /proevc.")
  .refine((value) => !isReservedWebsiteSegment(value.slice(1)), "Đường dẫn này đang là một trang của website iOrder. Hãy chọn tên khác.");

const rulePathPattern = /^\/(?:[^\s?#%*\\]*?)(?:\/\*)?$/;
export const landingRuleSchema = z.object({
  from: z.string().trim().max(300).transform((value) => value.length > 1 ? value.replace(/\/+$/, "") : value).pipe(z.string().regex(rulePathPattern, "Đường dẫn trên landing phải bắt đầu bằng / (ví dụ /iorder hoặc /tin-tuc/*).")).refine((value) => !value.startsWith("//") && value !== landingMarkerPath, "Đường dẫn trên landing không hợp lệ."),
  /** Đường dẫn trên website iOrder (/contact) hoặc địa chỉ đầy đủ (https://…). */
  to: z.string().trim().min(1, "Vui lòng nhập địa chỉ đích.").max(1000).refine((value) => {
    if (/[\\\s]/.test(value)) return false;
    if (value.startsWith("/")) return !value.startsWith("//");
    try { return ["https:", "http:"].includes(new URL(value).protocol); } catch { return false; }
  }, "Đích phải là đường dẫn trên iorder.vn (ví dụ /contact) hoặc địa chỉ https://…"),
  statusCode: z.union([z.literal(301), z.literal(302)]),
}).strict();
export type LandingRule = z.infer<typeof landingRuleSchema>;

export const landingNotFoundModeSchema = z.enum(["not_found", "spa", "iorder"]);
export type LandingNotFoundMode = z.infer<typeof landingNotFoundModeSchema>;

/** Luật tạo vòng lặp: đích quay lại chính landing (qua đường dẫn vào trên iorder.vn, hoặc tên miền của landing) tại một địa chỉ cũng đang chuyển hướng. */
export function landingRuleProblem(rules: readonly LandingRule[], entryPaths: readonly string[], domain: string | null): string | null {
  const seen = new Set<string>();
  for (const rule of rules) {
    if (seen.has(rule.from)) return `Đường dẫn ${rule.from} có hai dòng chuyển hướng.`;
    seen.add(rule.from);
  }
  for (const rule of rules) {
    const path = landingPathOf(rule.to, entryPaths, domain);
    if (path !== null && matchLandingRule(rules, path)) return `Chuyển hướng từ ${rule.from} quay lại chính landing page và tạo vòng lặp. Hãy đổi đích.`;
  }
  return null;
}
function landingPathOf(to: string, entryPaths: readonly string[], domain: string | null): string | null {
  if (to.startsWith("/")) {
    const path = to.split(/[?#]/)[0];
    const entry = entryPaths.find((item) => path === item || path.startsWith(`${item}/`));
    return entry ? path.slice(entry.length) || "/" : null;
  }
  const url = new URL(to);
  return domain && bareHost(url.hostname) === domain ? url.pathname : null;
}
/** Luật áp dụng cho đường dẫn trên landing: khớp đúng thắng luật "/*"; `rest` là phần sau tiền tố của luật "/*". */
export function matchLandingRule(rules: readonly LandingRule[], pathname: string): { rule: LandingRule; rest: string } | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") || "/" : pathname;
  const exact = rules.find((rule) => rule.from === path);
  if (exact) return { rule: exact, rest: "" };
  const wide = rules.filter((rule) => rule.from.endsWith("/*") && (path === rule.from.slice(0, -2) || path.startsWith(rule.from.slice(0, -1)))).sort((a, b) => b.from.length - a.from.length)[0];
  return wide ? { rule: wide, rest: path.slice(wide.from.length - 2) } : null;
}

// --- Dữ liệu lưu và gửi giữa CMS, Backend, website

export const landingCodeSchema = z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Mã chỉ gồm chữ thường không dấu, số và dấu gạch ngang.").min(2, "Mã cần ít nhất 2 ký tự.").max(40, "Mã tối đa 40 ký tự.");
export const landingNameSchema = z.string().trim().min(1, "Nhập tên landing page.").max(120, "Tên tối đa 120 ký tự.");
export const landingCreateSchema = z.object({ name: landingNameSchema, code: landingCodeSchema, domain: landingDomainSchema.default(null) }).strict();
export const landingSettingsSchema = z.object({
  name: landingNameSchema,
  domain: landingDomainSchema,
  isEnabled: z.boolean(),
  entryPaths: z.array(landingEntryPathSchema).max(10, "Tối đa 10 đường dẫn vào.").transform((paths) => [...new Set(paths)]),
  redirectRules: z.array(landingRuleSchema).max(200, "Tối đa 200 dòng chuyển hướng."),
  notFoundMode: landingNotFoundModeSchema,
}).strict();
export type LandingSettings = z.infer<typeof landingSettingsSchema>;
export const landingSettingsWriteSchema = z.object({ expectedVersion: expectedVersionSchema, values: landingSettingsSchema }).strict();

export const landingFilesWriteSchema = z.object({
  expectedVersion: expectedVersionSchema,
  /** replace: thay toàn bộ mã nguồn nháp bằng danh sách này; merge: thêm/ghi đè đúng các tệp này. */
  mode: z.enum(["replace", "merge"]),
  set: z.array(z.object({ path: landingFilePathSchema, sha256: landingShaSchema }).strict()).max(landingMaxFiles, `Tối đa ${landingMaxFiles} tệp.`),
  remove: z.array(landingFilePathSchema).max(landingMaxFiles).default([]),
}).strict();
export const landingReleaseWriteSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("publish"), expectedVersion: expectedVersionSchema, note: z.string().trim().max(300).default("") }).strict(),
  z.object({ action: z.literal("activate"), expectedVersion: expectedVersionSchema, number: z.number().int().positive() }).strict(),
  z.object({ action: z.literal("remove_release"), expectedVersion: expectedVersionSchema, number: z.number().int().positive() }).strict(),
]);

export const landingDomainCheckSchema = z.object({
  checkedAt: z.string(),
  ok: z.boolean(),
  /** Máy chủ tên miền (nơi quản lý bản ghi DNS). */
  nameservers: z.array(z.string()),
  records: z.array(z.object({ host: z.string(), addresses: z.array(z.string()) })),
  https: z.object({ ok: z.boolean(), message: z.string() }),
});
export type LandingDomainCheck = z.infer<typeof landingDomainCheckSchema>;

/** Website trong mạng Docker của máy chủ, nơi Cloudflare Tunnel chuyển khách của landing tới (ô Service URL của route). */
export const landingTunnelService = "http://website:3000";
/** Tên miền đã giao cho Cloudflare quản lý DNS chưa: Tunnel chỉ nhận được tên miền khi mọi nameserver là của Cloudflare. */
export const usesCloudflareDns = (nameservers: readonly string[]) => nameservers.length > 0 && nameservers.every((name) => /\.ns\.cloudflare\.com\.?$/i.test(name));

export const landingReleaseSchema = z.object({ number: z.number().int().positive(), fileCount: z.number().int(), totalBytes: z.number().int(), note: z.string(), createdAt: z.string(), createdByName: z.string().nullable() });
export type LandingRelease = z.infer<typeof landingReleaseSchema>;
export const landingSiteSummarySchema = z.object({ id: z.string().uuid(), code: z.string(), name: z.string(), domain: z.string().nullable(), isEnabled: z.boolean(), domainVerified: z.boolean(), liveReleaseNumber: z.number().int().nullable(), fileCount: z.number().int(), hasDraftChanges: z.boolean(), updatedAt: z.string() });
export type LandingSiteSummary = z.infer<typeof landingSiteSummarySchema>;
export const landingSiteDetailSchema = landingSiteSummarySchema.extend({
  version: z.number().int().nonnegative(), files: landingFilesSchema, entryPaths: z.array(z.string()), redirectRules: z.array(landingRuleSchema), notFoundMode: landingNotFoundModeSchema,
  domainCheck: landingDomainCheckSchema.nullable(), releases: z.array(landingReleaseSchema),
});
export type LandingSiteDetail = z.infer<typeof landingSiteDetailSchema>;

/** Mã băm chỉ phiên bản sắp xóa còn dùng: không có trong bản nháp hay phiên bản nào khác, nên xóa khỏi kho được. */
export function unusedLandingBlobs(removed: readonly LandingFile[], kept: readonly (readonly LandingFile[])[]): string[] {
  const used = new Set(kept.flat().map((file) => file.sha256));
  return [...new Set(removed.map((file) => file.sha256))].filter((sha256) => !used.has(sha256));
}

/** Landing mà website cần biết để nhận yêu cầu theo tên miền; `files` là bản đang chạy (null: chưa bật hoặc chưa xuất bản). */
export const landingRuntimeSchema = z.object({
  id: z.string().uuid(), name: z.string(), domain: z.string().nullable(), domainVerified: z.boolean(), entryPaths: z.array(z.string()), redirectRules: z.array(landingRuleSchema), notFoundMode: landingNotFoundModeSchema,
  files: landingFilesSchema.nullable(),
});
export type LandingRuntime = z.infer<typeof landingRuntimeSchema>;
/** `websiteOrigin`: địa chỉ chính của website iOrder (CMS › Tên miền & SEO), gốc của các đích "/…"; null khi chưa cấu hình. */
export const landingRegistrySchema = z.object({ websiteOrigin: z.string().nullable(), sites: z.array(landingRuntimeSchema) });
export type LandingRegistry = z.infer<typeof landingRegistrySchema>;
