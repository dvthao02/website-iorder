// Gọi Google cho luồng "Đăng nhập Google" của Search Console: lấy mã xác minh quyền sở hữu website (Site Verification API), xác minh,
// thêm website vào Search Console và gửi sơ đồ trang (Search Console API). Nhận `fetch` từ ngoài để kiểm thử không gọi mạng.
// Địa chỉ Google là hằng số; không ghi token vào nhật ký hay thông báo lỗi.

export const searchConsoleManageScope = "https://www.googleapis.com/auth/webmasters";
export const siteVerificationScope = "https://www.googleapis.com/auth/siteverification";
/** Quyền xin khi đăng nhập: email tài khoản, quản lý Search Console (thêm website, gửi sitemap, đọc số liệu) và xác minh quyền sở hữu website. */
export const searchConsoleOAuthScopes = ["openid", "email", searchConsoleManageScope, siteVerificationScope] as const;

const siteVerificationBase = "https://www.googleapis.com/siteVerification/v1";
const webmastersBase = "https://www.googleapis.com/webmasters/v3";
const requestTimeoutMs = 15_000;

type FetchFunction = typeof fetch;

/**
 * Lỗi Google API. `reason` lấy từ chi tiết lỗi của Google (SERVICE_DISABLED khi project Google Cloud chưa bật API đó);
 * `activationUrl` là trang bật API Google gửi kèm, để người vận hành bấm một lần.
 */
export class GoogleApiCallError extends Error {
  constructor(message: string, readonly status: number, readonly reason?: string, readonly activationUrl?: string, readonly serviceName?: string) {
    super(message);
    this.name = "GoogleApiCallError";
  }
}

type GoogleErrorBody = { error?: { message?: unknown; status?: unknown; errors?: Array<{ reason?: unknown }>; details?: Array<{ reason?: unknown; metadata?: Record<string, unknown> }> } };

const text = (value: unknown) => typeof value === "string" ? value : undefined;

/** Chỉ nhận đường bật API nằm trên trang Google Cloud (không để lỗi lạ dẫn người vận hành sang trang khác). */
function googleConsoleUrl(raw: unknown) {
  const value = text(raw);
  try { return value && /(^|\.)(console\.developers\.google\.com|console\.cloud\.google\.com)$/.test(new URL(value).hostname) ? value : undefined; } catch { return undefined; }
}

/** Đọc lỗi Google: lý do, đường bật API (chỉ nhận trang của Google), tên dịch vụ. */
export function parseGoogleError(status: number, payload: unknown): GoogleApiCallError {
  const error = (payload as GoogleErrorBody | null)?.error;
  const detail = error?.details?.find((item) => typeof item.reason === "string");
  const reason = text(detail?.reason) ?? text(error?.errors?.[0]?.reason) ?? text(error?.status);
  const metadata = detail?.metadata ?? {};
  const message = text(error?.message)?.slice(0, 300) ?? `Google trả HTTP ${status}.`;
  return new GoogleApiCallError(message, status, reason === "accessNotConfigured" ? "SERVICE_DISABLED" : reason, googleConsoleUrl(metadata.activationUrl), text(metadata.serviceTitle) ?? text(metadata.service));
}

async function call<T>(fetchFn: FetchFunction, token: string, method: "GET" | "POST" | "PUT", url: string, body?: unknown): Promise<T | null> {
  let response: Response;
  try {
    response = await fetchFn(url, {
      method,
      headers: { authorization: `Bearer ${token}`, accept: "application/json", ...(body === undefined ? {} : { "content-type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      cache: "no-store",
      signal: AbortSignal.timeout(requestTimeoutMs),
    });
  } catch {
    throw new GoogleApiCallError("Không kết nối được tới Google.", 0, "NETWORK");
  }
  const text = await response.text().catch(() => "");
  let payload: unknown = null;
  try { payload = text ? JSON.parse(text) : null; } catch { payload = null; }
  if (!response.ok) throw parseGoogleError(response.status, payload);
  return payload as T | null;
}

/** Địa chỉ thuộc tính dạng tiền tố URL Google dùng: gốc website kèm dấu "/" (https://iorder.vn/). */
export function propertyUrlOf(siteUrl: string) {
  return `${new URL(siteUrl).origin}/`;
}

/** Mã của thẻ meta google-site-verification Google cấp cho website (chỉ phần content). */
export async function requestMetaVerificationCode(fetchFn: FetchFunction, token: string, propertyUrl: string) {
  const payload = await call<{ token?: unknown }>(fetchFn, token, "POST", `${siteVerificationBase}/token`, { verificationMethod: "META", site: { type: "SITE", identifier: propertyUrl } });
  const raw = typeof payload?.token === "string" ? payload.token : "";
  const code = /content\s*=\s*["']([^"']+)["']/i.exec(raw)?.[1] ?? raw;
  if (!/^[A-Za-z0-9_-]{20,120}$/.test(code)) throw new GoogleApiCallError("Google trả mã xác minh không hợp lệ.", 200, "BAD_RESPONSE");
  return code;
}

/** Nhờ Google đọc trang chủ để xác nhận thẻ meta (người đăng nhập thành chủ sở hữu đã xác minh). */
export async function verifySiteOwnership(fetchFn: FetchFunction, token: string, propertyUrl: string) {
  await call(fetchFn, token, "POST", `${siteVerificationBase}/webResource?verificationMethod=META`, { site: { type: "SITE", identifier: propertyUrl } });
}

export type SearchConsoleSiteEntry = { siteUrl: string; permissionLevel?: string };

export async function listSearchConsoleSites(fetchFn: FetchFunction, token: string): Promise<SearchConsoleSiteEntry[]> {
  const payload = await call<{ siteEntry?: Array<{ siteUrl?: unknown; permissionLevel?: unknown }> }>(fetchFn, token, "GET", `${webmastersBase}/sites`);
  return (payload?.siteEntry ?? []).flatMap((entry) => typeof entry.siteUrl === "string" ? [{ siteUrl: entry.siteUrl, ...typeof entry.permissionLevel === "string" ? { permissionLevel: entry.permissionLevel } : {} }] : []);
}

/** Thêm website vào Search Console của tài khoản (gọi lại khi đã có cũng không sao). */
export async function addSearchConsoleSite(fetchFn: FetchFunction, token: string, propertyUrl: string) {
  await call(fetchFn, token, "PUT", `${webmastersBase}/sites/${encodeURIComponent(propertyUrl)}`);
}

/** Gửi sơ đồ trang (sitemap.xml) cho Google. */
export async function submitSearchConsoleSitemap(fetchFn: FetchFunction, token: string, property: string, sitemapUrl: string) {
  await call(fetchFn, token, "PUT", `${webmastersBase}/sites/${encodeURIComponent(property)}/sitemaps/${encodeURIComponent(sitemapUrl)}`);
}

/** Thuộc tính đã có của website mà tài khoản là chủ sở hữu hoặc toàn quyền (không cần xác minh lại); ưu tiên loại "Tên miền". */
export function ownedProperty(entries: readonly SearchConsoleSiteEntry[], siteUrl: string) {
  const host = new URL(siteUrl).hostname.toLowerCase();
  const apex = host.replace(/^www\./, "");
  const candidates = [`sc-domain:${apex}`, propertyUrlOf(siteUrl).toLowerCase()];
  const usable = entries.filter((entry) => entry.permissionLevel === "siteOwner" || entry.permissionLevel === "siteFullUser");
  for (const candidate of candidates) {
    const match = usable.find((entry) => entry.siteUrl.toLowerCase() === candidate);
    if (match) return match.siteUrl;
  }
  return undefined;
}
