import { landingMarkerPath, matchLandingRule, type LandingFile, type LandingRegistry, type LandingRuntime } from "./landing-sites.contract";

// Phần thuần (không đọc mạng, không phụ thuộc Next) quyết định website trả gì cho một yêu cầu tới tên miền của landing.

export type LandingAnswer =
  | { type: "marker" }
  | { type: "redirect"; location: string; status: number }
  | { type: "file"; file: LandingFile; status: 200 | 404 }
  | { type: "text"; body: string; contentType: string }
  | { type: "passthrough" }
  | { type: "missing" };

const hostName = (raw: string | null | undefined) => raw?.split(",")[0]?.trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "") || null;

/** Landing đang giữ tên miền của yêu cầu; `www` là true khi khách vào biến thể www. */
export function findLandingByHost(sites: readonly LandingRuntime[], rawHost: string | null | undefined): { site: LandingRuntime; www: boolean } | null {
  const host = hostName(rawHost);
  if (!host) return null;
  const bare = host.replace(/^www\./, "");
  const site = sites.find((item) => item.domain === bare);
  return site ? { site, www: host !== bare } : null;
}

/** iorder.vn/proevc(/…) → https://proevc.vn(/…). Chỉ khi landing đang chạy và tên miền đã kiểm tra được, để không đưa khách tới trang chết. */
export function landingEntryRedirect(sites: readonly LandingRuntime[], pathname: string, search: string): string | null {
  const path = pathname.toLowerCase();
  for (const site of sites) {
    if (!site.domain || !site.files || !site.domainVerified) continue;
    const entry = site.entryPaths.find((item) => path === item || path.startsWith(`${item}/`));
    if (entry) return `https://${site.domain}${pathname.slice(entry.length) || "/"}${search}`;
  }
  return null;
}

/** Địa chỉ đích của một luật: "/…" nằm trên website iOrder; giữ query của khách khi đích chưa có query. */
export function landingRuleLocation(to: string, rest: string, search: string, websiteOrigin: string): string {
  const url = new URL(to.endsWith("/*") ? `${to.slice(0, -2)}${rest}` || "/" : to, websiteOrigin);
  if (!url.search) url.search = search;
  return url.toString();
}

export function decodeLandingPath(pathname: string): string | null {
  try { return decodeURIComponent(pathname).normalize("NFC").replace(/^\/+/, ""); } catch { return null; }
}

/** Tệp ứng với đường dẫn: đúng tên, thư mục có index.html, hoặc bỏ đuôi .html; cuối cùng không phân biệt hoa thường (mã viết trên Windows hay lệch chữ hoa). */
export function findLandingFile(files: readonly LandingFile[], path: string): { file: LandingFile; directory: boolean } | null {
  const clean = path.replace(/\/+$/, "");
  const names = path === "" || path.endsWith("/") ? [`${clean}${clean ? "/" : ""}index.html`] : [clean, `${clean}.html`, `${clean}/index.html`];
  const isDirectory = (name: string) => Boolean(clean) && name === `${clean}/index.html`;
  for (const name of names) { const file = files.find((item) => item.path === name); if (file) return { file, directory: isDirectory(name) }; }
  for (const name of names) { const file = files.find((item) => item.path.toLowerCase() === name.toLowerCase()); if (file) return { file, directory: isDirectory(name) }; }
  return null;
}

const escapeXml = (value: string) => value.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);
const encodePath = (path: string) => path.split("/").map(encodeURIComponent).join("/");
/** Sơ đồ trang tự sinh khi mã nguồn không có sitemap.xml: mọi trang .html trừ 404. */
export function landingSitemap(domain: string, files: readonly LandingFile[]): string {
  const pages = files.filter((file) => /\.html?$/i.test(file.path) && !/(?:^|\/)404\.html$/i.test(file.path)).map((file) => file.path.replace(/(^|\/)index\.html$/i, "$1").replace(/\.html$/i, ""));
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[...new Set(pages)].sort().map((page) => `  <url><loc>${escapeXml(`https://${domain}/${encodePath(page)}`)}</loc></url>`).join("\n")}\n</urlset>\n`;
}

const passthroughPaths = new Set(["/api/v1/leads", "/api/v1/visits"]);

/** Đường dẫn không có trong mã nguồn: phần dùng chung với website iOrder, tệp tự sinh, rồi tới cách xử lý trang không tồn tại. */
function answerWithoutFile(site: LandingRuntime, files: readonly LandingFile[], pathname: string, path: string, websiteOrigin: string | null): LandingAnswer {
  if (passthroughPaths.has(pathname) || pathname.startsWith("/media/")) return { type: "passthrough" };
  if (path === "robots.txt") return { type: "text", contentType: "text/plain; charset=utf-8", body: `User-agent: *\nAllow: /\n\nSitemap: https://${site.domain}/sitemap.xml\n` };
  if (path === "sitemap.xml") return { type: "text", contentType: "application/xml; charset=utf-8", body: landingSitemap(site.domain ?? "", files) };
  // Tệp tĩnh thiếu (ảnh, js…) luôn là 404: trả HTML thay cho ảnh chỉ làm lỗi khó tìm hơn.
  if (/\.[a-z0-9]+$/i.test(path) && !/\.html?$/i.test(path)) return { type: "missing" };
  if (site.notFoundMode === "iorder" && websiteOrigin) return { type: "redirect", location: `${websiteOrigin}/`, status: 302 };
  const home = site.notFoundMode === "spa" ? findLandingFile(files, "") : null;
  if (home) return { type: "file", file: home.file, status: 200 };
  const own = findLandingFile(files, "404.html");
  return own ? { type: "file", file: own.file, status: 404 } : { type: "missing" };
}

export function answerLandingRequest({ site, www, pathname, search, websiteOrigin }: { site: LandingRuntime; www: boolean; pathname: string; search: string; websiteOrigin: LandingRegistry["websiteOrigin"] }): LandingAnswer {
  if (pathname === landingMarkerPath) return { type: "marker" };
  if (www) return { type: "redirect", location: `https://${site.domain}${pathname}${search}`, status: 301 };
  const { files } = site;
  if (!files) return { type: "missing" };
  const path = decodeLandingPath(pathname);
  if (path === null) return { type: "missing" };
  const rule = matchLandingRule(site.redirectRules, `/${path}`);
  if (rule && (websiteOrigin || !rule.rule.to.startsWith("/"))) return { type: "redirect", location: landingRuleLocation(rule.rule.to, rule.rest, search, websiteOrigin ?? "https://redirect.invalid"), status: rule.rule.statusCode };
  const found = findLandingFile(files, path);
  // Trang trong thư mục cần dấu / cuối để liên kết tương đối (css/a.css) trỏ đúng thư mục đó.
  if (found?.directory && !pathname.endsWith("/")) return { type: "redirect", location: `https://${site.domain}${pathname}/${search}`, status: 301 };
  return found ? { type: "file", file: found.file, status: 200 } : answerWithoutFile(site, files, pathname, path, websiteOrigin);
}

/**
 * Bản xem trước chạy dưới /landing-preview/<token>/ của website iOrder: đổi các địa chỉ bắt đầu bằng "/" trong HTML/CSS sang dưới tiền tố đó. Địa chỉ
 * do JavaScript tự ghép không đổi được; trên tên miền thật thì không cần bước này.
 */
export function rewritePreviewUrls(text: string, kind: "html" | "css", prefix: string): string {
  const css = (value: string) => value.replace(/(url\(\s*["']?|@import\s+["'])\/(?!\/)/gi, `$1${prefix}/`);
  if (kind === "css") return css(text);
  return css(text)
    .replace(/(\s(?:src|href|action|poster|data-src|data-href)\s*=\s*["'])\/(?!\/)/gi, `$1${prefix}/`)
    .replace(/(\ssrcset\s*=\s*")([^"]*)"/gi, (_, start: string, value: string) => `${start}${value.replace(/(^|,\s*)\/(?!\/)/g, `$1${prefix}/`)}"`);
}
