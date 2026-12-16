/**
 * Mỗi trang chỉ nên có một địa chỉ: tên miền chính là `siteUrl` đặt ở CMS › SEO (ví dụ https://www.iorder.vn).
 * Khi khách hoặc Google vào biến thể còn lại của cùng tên miền (iorder.vn ↔ www.iorder.vn) thì chuyển 301 sang tên miền chính.
 * Chỉ đổi giữa hai biến thể có/không có "www."; host khác (localhost, IP LAN, tên miền xem thử) giữ nguyên để không làm hỏng môi trường dev.
 */
function hostOf(value: string | null | undefined) {
  const host = value?.split(",")[0]?.trim().toLowerCase().replace(/\.$/, "");
  return host ? host : null;
}

function withoutWww(host: string) {
  return host.replace(/^www\./, "");
}

/**
 * Tên miền phụ cũng phục vụ website khách (ví dụ iorder.com.vn đang trỏ vào cùng website): đặt ở biến môi trường SITE_ALIAS_HOSTS của container website,
 * cách nhau bằng dấu phẩy. Mặc định trống, không chuyển hướng gì thêm; chỉ bật khi đã chắc tên miền đó không còn dùng cho việc khác.
 * Không bao giờ ghi tên miền CMS (cms.iorder.com.vn) vào đây: CMS là ứng dụng riêng, không đi qua website.
 */
export function parseAliasHosts(raw: string | null | undefined) {
  return (raw ?? "").split(",").map(item => item.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[/:].*$/, "")).filter(item => item.includes("."));
}

/** Trả về địa chỉ đích (giữ đường dẫn và query) nếu `requestHost` là biến thể www/không www của tên miền chính hoặc một tên miền phụ đã khai, ngược lại trả về null. */
export function canonicalHostRedirect(input: { requestHost: string | null | undefined; siteUrl: string | null | undefined; pathWithSearch: string; allowIndexing: boolean; aliasHosts?: readonly string[] }): string | null {
  if (!input.siteUrl || !input.allowIndexing) return null;
  let site: URL;
  try {
    site = new URL(input.siteUrl);
  } catch {
    return null;
  }
  if (site.protocol !== "https:" && site.protocol !== "http:") return null;
  const requestHost = hostOf(input.requestHost)?.replace(/:\d+$/, "");
  const siteHost = site.hostname.toLowerCase();
  if (!requestHost || requestHost === siteHost) return null;
  if (siteHost.includes(".") && (input.aliasHosts ?? []).some(alias => withoutWww(alias) === withoutWww(requestHost) && withoutWww(alias) !== withoutWww(siteHost))) return `${site.origin}${input.pathWithSearch}`;
  if (!siteHost.includes(".") || withoutWww(requestHost) !== withoutWww(siteHost)) return null;
  return `${site.origin}${input.pathWithSearch}`;
}

/**
 * Canonical nhập tay ở CMS (ví dụ trang chủ ghi "https://iorder.com.vn") dễ lỗi thời khi đổi tên miền chính.
 * Canonical trỏ về chính trang này (cùng đường dẫn) hoặc về tên miền của website (www/không www, tên miền phụ đã khai) thì đổi sang
 * đường dẫn tương đối để Next ghép với `siteUrl` hiện tại; chỉ giữ nguyên canonical sang website khác với đường dẫn khác (chủ ý trỏ chéo).
 */
export function ownCanonical(input: { override: string | null | undefined; path: string; siteUrl: string | null | undefined; aliasHosts?: readonly string[] }): string | undefined {
  const override = input.override?.trim();
  if (!override) return undefined;
  let target: URL;
  try {
    target = new URL(override);
  } catch {
    return override;
  }
  const local = `${target.pathname.replace(/(.)\/$/, "$1")}${target.search}`;
  const samePage = local === input.path;
  let siteHost: string | null = null;
  try { siteHost = input.siteUrl ? new URL(input.siteUrl).hostname.toLowerCase() : null; } catch { siteHost = null; }
  const host = withoutWww(target.hostname.toLowerCase());
  const own = (siteHost && host === withoutWww(siteHost)) || (input.aliasHosts ?? []).some(alias => withoutWww(alias) === host);
  return own || samePage ? local : override;
}
