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

/** Trả về địa chỉ đích (giữ đường dẫn và query) nếu `requestHost` là biến thể www/không www của tên miền chính, ngược lại trả về null. */
export function canonicalHostRedirect(input: { requestHost: string | null | undefined; siteUrl: string | null | undefined; pathWithSearch: string; allowIndexing: boolean }): string | null {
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
  if (!siteHost.includes(".") || withoutWww(requestHost) !== withoutWww(siteHost)) return null;
  return `${site.origin}${input.pathWithSearch}`;
}
