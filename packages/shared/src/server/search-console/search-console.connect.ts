import { getCmsSecret, getSecretsOverview, putServerSecret, removeServerSecret, verifyReauthentication } from "../secrets/secrets";
import { getPublishingConfig, getPublishingConfigWithVersion, updatePublishingConfig } from "../settings/publishing.service";
import { logger } from "../shared/logger";
import { searchConsoleConnectRepository } from "./search-console.connect.repository";
import { createSearchConsoleConnectService } from "./search-console.connect.service";

export { SearchConsoleConnectError } from "./search-console.connect.service";
export { InvalidPasswordError, SecretsError, TooManyAttemptsError } from "../secrets/secrets";

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// "Đăng nhập Google" cho Search Console với phụ thuộc thật. Xem search-console.connect.service.ts.
const service = createSearchConsoleConnectService({
  repository: searchConsoleConnectRepository,
  secrets: {
    get: getCmsSecret,
    put: putServerSecret,
    remove: removeServerSecret,
    verifyPassword: ({ userId, password }) => verifyReauthentication({ userId, password, subject: "search_console_refresh_token" }),
    masterKeyState: async () => (await getSecretsOverview()).masterKey,
  },
  env: process.env,
  fetch: (input, init) => globalThis.fetch(input, init),
  now: () => new Date(),
  log: (message, context) => logger.warn(message, context),
  siteUrl: async () => (await getPublishingConfig()).siteUrl,
  // Mã xác minh vào Cài đặt › Tên miền & SEO: website gắn thẻ meta google-site-verification lên mọi trang (app/layout.tsx).
  async saveVerificationCode(code, userId) {
    const { config, version } = await getPublishingConfigWithVersion();
    if (config.googleSiteVerification === code) return false;
    await updatePublishingConfig({ ...config, googleSiteVerification: code }, userId, version);
    return true;
  },
  async websiteHasVerificationTag(propertyUrl, code) {
    const response = await globalThis.fetch(propertyUrl, { cache: "no-store", redirect: "follow", signal: AbortSignal.timeout(8_000), headers: { accept: "text/html" } });
    const html = await response.text();
    return new RegExp(`<meta[^>]+google-site-verification[^>]+content="${escapeRegExp(code)}"`, "i").test(html);
  },
});

export const getSearchConsoleConnectStatus = service.getStatus;
export const startSearchConsoleConnect = service.startConnect;
export const finishSearchConsoleConnect = service.finishConnect;
export const disconnectSearchConsole = service.disconnect;
/** Chạy lại các bước tự động (xác minh, thêm website, gửi sitemap). Lỗi Google nằm trong kết quả, không ném. */
export const runSearchConsoleSetup = service.runSetup;
/** Cho phần đọc số liệu Search Console: kết nối bằng tài khoản Google đang dùng được (nếu có). */
export const searchConsoleOAuthSession = service.oauthSession;
