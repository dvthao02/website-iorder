import type { SecretKey } from "../secrets/secrets.contract";
import { buildAuthorizationUrl, createPkcePair, exchangeAuthorizationCode, GoogleOAuthError, refreshAccessToken, revokeGoogleToken } from "../gmail/gmail.google";
import { createPendingConnections } from "../gmail/gmail.pending";
import {
  emptySetupSteps, searchConsoleCallbackPath, searchConsoleStatePrefix,
  type SearchConsoleConnectStatus, type SearchConsoleConnection, type SearchConsoleSetupStepId,
} from "./search-console.connect.contract";
import {
  addSearchConsoleSite, GoogleApiCallError, listSearchConsoleSites, ownedProperty, propertyUrlOf, requestMetaVerificationCode,
  searchConsoleManageScope, searchConsoleOAuthScopes, siteVerificationScope, submitSearchConsoleSitemap, verifySiteOwnership,
} from "./search-console.google";

// "Đăng nhập Google" cho Search Console: một nút bấm, đăng nhập, cấp quyền; sau đó CMS tự làm hết:
//   1. Xác minh quyền sở hữu website: xin Google mã thẻ meta, lưu vào Tên miền & SEO (website tự gắn lên trang chủ), nhờ Google kiểm.
//      Bỏ qua khi tài khoản đã là chủ sở hữu/toàn quyền của website trong Search Console.
//   2. Thêm website vào Search Console của tài khoản.
//   3. Gửi sitemap.xml.
// Sau đó màn Search Console và Bảng điều khiển đọc số liệu bằng chính kết nối này (search-console.ts › oauthSession).
// Dịch vụ nhận phụ thuộc từ ngoài để kiểm thử không cần Google hay database.

export type SearchConsoleConnectErrorCode = "CLIENT_MISSING" | "INVALID_REDIRECT" | "STATE_INVALID" | "NOT_CONNECTED" | "GOOGLE_ERROR";

export class SearchConsoleConnectError extends Error {
  constructor(message: string, readonly code: SearchConsoleConnectErrorCode) {
    super(message);
    this.name = "SearchConsoleConnectError";
  }
}

export type SearchConsoleConnectRepository = {
  read(): Promise<SearchConsoleConnection | null>;
  save(connection: SearchConsoleConnection, userId: string | null, action?: "connect" | "setup"): Promise<void>;
  remove(userId: string): Promise<void>;
};

export type SearchConsoleConnectDependencies = {
  repository: SearchConsoleConnectRepository;
  secrets: {
    get(key: SecretKey): Promise<string | undefined>;
    put(input: { userId: string; key: SecretKey; value: string }): Promise<void>;
    remove(input: { userId: string; key: SecretKey }): Promise<void>;
    verifyPassword(input: { userId: string; password: string }): Promise<void>;
    masterKeyState?(): Promise<"ok" | "missing" | "invalid">;
  };
  env: Record<string, string | undefined>;
  fetch: typeof fetch;
  now: () => Date;
  log: (message: string, context?: Record<string, unknown>) => void;
  /** Địa chỉ website công khai (Tên miền & SEO). */
  siteUrl: () => Promise<string | null>;
  /** Lưu mã xác minh vào Tên miền & SEO; trả true nếu giá trị đổi (cần làm mới website). */
  saveVerificationCode: (code: string, userId: string) => Promise<boolean>;
  /** Trang chủ công khai đã có thẻ xác minh với mã này chưa (để Google kiểm là thấy ngay); ném lỗi khi máy chủ không tự mở được website. */
  websiteHasVerificationTag: (propertyUrl: string, code: string) => Promise<boolean>;
  sleep?: (ms: number) => Promise<void>;
  pending?: ReturnType<typeof createPendingConnections>;
};

/** Hooks từ Backend: làm mới website ngay khi vừa lưu mã xác minh. */
export type SetupHooks = { refreshWebsite?: () => Promise<unknown> };

const refreshMarginMs = 60_000;
const tagWaitAttempts = 8;
const tagWaitMs = 2_500;

const friendlyOAuthError: Record<string, string> = {
  invalid_client: "Google không nhận Client ID hoặc Client secret (dùng chung với Gmail). Kiểm tra ở khung Mã khách Google (Client ID) cuối màn Search Console.",
  unauthorized_client: "Google không cho Client ID này xin quyền. Kiểm tra loại ứng dụng phải là Web application.",
  redirect_uri_mismatch: "Địa chỉ quay lại chưa được đăng ký ở Google Cloud (mục Authorized redirect URIs).",
  invalid_grant: "Mã cấp quyền đã dùng hoặc hết hạn. Bấm Đăng nhập Google lại.",
};

function oauthMessage(error: unknown) {
  if (error instanceof GoogleOAuthError) return friendlyOAuthError[error.code] ?? error.message;
  return "Lỗi không xác định khi đăng nhập Google.";
}

const stepLabels: Record<SearchConsoleSetupStepId, string> = { verify: "xác minh quyền sở hữu website", property: "thêm website vào Search Console", sitemap: "gửi sitemap" };

/** Lời giải thích cho người vận hành khi một bước không làm được; kèm đường bật API nếu project Google Cloud chưa bật. */
export function explainSetupError(error: unknown, step: SearchConsoleSetupStepId): NonNullable<SearchConsoleConnection["problem"]> {
  if (error instanceof GoogleApiCallError) {
    if (error.reason === "SERVICE_DISABLED") {
      const service = error.serviceName ?? (step === "verify" ? "Google Site Verification API" : "Google Search Console API");
      return { message: `Project Google Cloud (cùng project với Gmail) chưa bật “${service}”. Bấm nút bật API bên dưới (một lần, chọn Enable), đợi khoảng 1 phút rồi bấm “Làm lại”.`, activationUrl: error.activationUrl ?? null, serviceName: service };
    }
    if (step === "verify" && (error.status === 400 || error.status === 403)) return { message: "Google chưa đọc được thẻ xác minh trên trang chủ website. Website có thể đang lưu bản cũ: đợi 1–2 phút rồi bấm “Làm lại”.", activationUrl: null, serviceName: null };
    if (error.status === 401) return { message: "Phiên đăng nhập Google đã hết hiệu lực. Bấm “Đăng nhập Google” lại.", activationUrl: null, serviceName: null };
    if (error.status === 403) return { message: `Tài khoản Google chưa có quyền ${stepLabels[step]}. Đăng nhập bằng tài khoản quản lý website, hoặc bấm “Làm lại”.`, activationUrl: null, serviceName: null };
    if (error.status === 429) return { message: "Google đang giới hạn số lần gọi. Đợi ít phút rồi bấm “Làm lại”.", activationUrl: null, serviceName: null };
    if (error.reason === "NETWORK") return { message: "Máy chủ không kết nối được tới Google. Thử lại sau.", activationUrl: null, serviceName: null };
    return { message: `Google từ chối bước ${stepLabels[step]}: ${error.message}`, activationUrl: null, serviceName: null };
  }
  if (error instanceof GoogleOAuthError) return { message: oauthMessage(error), activationUrl: null, serviceName: null };
  if (error instanceof SearchConsoleConnectError) return { message: error.message, activationUrl: null, serviceName: null };
  return { message: `Không ${stepLabels[step]} được. Bấm “Làm lại” sau ít phút.`, activationUrl: null, serviceName: null };
}

export function createSearchConsoleConnectService(deps: SearchConsoleConnectDependencies) {
  const pending = deps.pending ?? createPendingConnections({ now: () => deps.now().getTime() });
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const nowIso = () => deps.now().toISOString();
  let cachedAccessToken: { value: string; expiresAt: number } | null = null;
  let running: Promise<SearchConsoleConnection> | null = null;

  async function clientCredentials() {
    const clientId = deps.env.GOOGLE_OAUTH_CLIENT_ID?.trim() || await deps.secrets.get("google_oauth_client_id");
    const clientSecret = deps.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() || await deps.secrets.get("google_oauth_client_secret");
    return clientId && clientSecret ? { clientId, clientSecret } : null;
  }

  async function getStatus(): Promise<SearchConsoleConnectStatus> {
    const [connection, client, masterKey, websiteUrl] = await Promise.all([
      deps.repository.read(), clientCredentials(), deps.secrets.masterKeyState?.().catch(() => "ok" as const) ?? "ok" as const, deps.siteUrl().catch(() => null),
    ]);
    return { clientConfigured: Boolean(client), masterKey, connection, websiteUrl, callbackPath: searchConsoleCallbackPath };
  }

  /** Cùng quy tắc với Gmail: https (hoặc http trên localhost) và đúng đường dẫn quay lại đã đăng ký. */
  function validateRedirectUri(raw: string) {
    let url: URL | undefined;
    try { url = new URL(raw); } catch { url = undefined; }
    const local = url?.hostname === "localhost" || url?.hostname === "127.0.0.1";
    const secure = url?.protocol === "https:" || (url?.protocol === "http:" && local);
    if (!url || !secure || url.pathname !== searchConsoleCallbackPath || url.search || url.hash || url.username || url.password) {
      throw new SearchConsoleConnectError(`Địa chỉ quay lại không hợp lệ. Hãy mở CMS bằng địa chỉ https (hoặc localhost); đường dẫn phải là ${searchConsoleCallbackPath}.`, "INVALID_REDIRECT");
    }
    return url;
  }

  async function startConnect(input: { userId: string; password: string; redirectUri: string }) {
    const redirect = validateRedirectUri(input.redirectUri);
    const client = await clientCredentials();
    if (!client) throw new SearchConsoleConnectError("Chưa có Client ID và Client secret của Google (dùng chung với Gmail). Điền ở khung Mã khách Google (Client ID) cuối màn Search Console trước.", "CLIENT_MISSING");
    await deps.secrets.verifyPassword({ userId: input.userId, password: input.password });
    const { verifier, challenge } = createPkcePair();
    const state = `${searchConsoleStatePrefix}${pending.create({ userId: input.userId, redirectUri: redirect.toString(), verifier })}`;
    return { authUrl: buildAuthorizationUrl({ clientId: client.clientId, redirectUri: redirect.toString(), state, challenge, scopes: searchConsoleOAuthScopes }) };
  }

  async function finishConnect(input: { userId: string; code: string; state: string }, hooks: SetupHooks = {}) {
    const connecting = input.state.startsWith(searchConsoleStatePrefix) ? pending.consume(input.state.slice(searchConsoleStatePrefix.length), input.userId) : null;
    if (!connecting) throw new SearchConsoleConnectError("Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Bấm Đăng nhập Google lại.", "STATE_INVALID");
    const client = await clientCredentials();
    if (!client) throw new SearchConsoleConnectError("Chưa có Client ID và Client secret của Google.", "CLIENT_MISSING");
    let granted: { refreshToken: string; email: string };
    try {
      granted = await exchangeAuthorizationCode(deps.fetch, { ...client, redirectUri: connecting.redirectUri, code: input.code, verifier: connecting.verifier }, {
        scopes: [searchConsoleManageScope, siteVerificationScope],
        message: "Bạn chưa cấp đủ quyền. Bấm Đăng nhập Google lại và giữ tích tất cả các ô (Search Console và xác minh website).",
      });
    } catch (error) {
      deps.log("Search Console: không đổi được mã cấp quyền lấy token.", { code: error instanceof GoogleOAuthError ? error.code : "UNKNOWN" });
      throw new SearchConsoleConnectError(oauthMessage(error), "GOOGLE_ERROR");
    }
    const previous = await deps.secrets.get("search_console_refresh_token");
    await deps.secrets.put({ userId: input.userId, key: "search_console_refresh_token", value: granted.refreshToken });
    cachedAccessToken = null;
    const connection: SearchConsoleConnection = { email: granted.email, status: "connected", connectedAt: nowIso(), property: null, steps: emptySetupSteps(), lastRunAt: null, problem: null };
    await deps.repository.save(connection, input.userId, "connect");
    if (previous && previous !== granted.refreshToken) void revokeGoogleToken(deps.fetch, previous);
    return runSetup(input.userId, hooks);
  }

  async function disconnect(input: { userId: string; password: string }) {
    await deps.secrets.verifyPassword({ userId: input.userId, password: input.password });
    const token = await deps.secrets.get("search_console_refresh_token");
    if (token) await revokeGoogleToken(deps.fetch, token);
    await deps.secrets.remove({ userId: input.userId, key: "search_console_refresh_token" });
    await deps.repository.remove(input.userId);
    cachedAccessToken = null;
  }

  /** Mã truy cập ngắn hạn từ token làm mới; Google báo token hết hiệu lực thì đánh dấu cần đăng nhập lại. */
  async function accessToken() {
    if (cachedAccessToken && cachedAccessToken.expiresAt - refreshMarginMs > deps.now().getTime()) return cachedAccessToken.value;
    const [client, refreshToken] = await Promise.all([clientCredentials(), deps.secrets.get("search_console_refresh_token")]);
    if (!client || !refreshToken) throw new SearchConsoleConnectError("Chưa đăng nhập Google cho Search Console.", "NOT_CONNECTED");
    try {
      const refreshed = await refreshAccessToken(deps.fetch, { ...client, refreshToken });
      cachedAccessToken = { value: refreshed.accessToken, expiresAt: deps.now().getTime() + refreshed.expiresInSeconds * 1000 };
      return cachedAccessToken.value;
    } catch (error) {
      if (error instanceof GoogleOAuthError && error.code === "invalid_grant") {
        const current = await deps.repository.read();
        if (current && current.status !== "needs_reconnect") await deps.repository.save({ ...current, status: "needs_reconnect", problem: { message: "Google đã thu hồi quyền hoặc phiên đăng nhập hết hạn. Bấm “Đăng nhập Google” lại.", activationUrl: null, serviceName: null } }, null);
      }
      throw error;
    }
  }

  /** Cho phần đọc số liệu (search-console.ts): có kết nối đang dùng được thì trả email và hàm lấy mã truy cập. */
  async function oauthSession() {
    const connection = await deps.repository.read();
    if (!connection || connection.status !== "connected") return undefined;
    return { email: connection.email, token: accessToken };
  }

  async function waitForTag(propertyUrl: string, code: string) {
    for (let attempt = 0; attempt < tagWaitAttempts; attempt += 1) {
      const found = await deps.websiteHasVerificationTag(propertyUrl, code).catch(() => null);
      // Máy chủ không tự mở được website (mạng nội bộ chặn chẳng hạn): không đợi nữa, để Google tự kiểm.
      if (found === null) return false;
      if (found) return true;
      await sleep(tagWaitMs);
    }
    return false;
  }

  async function setup(userId: string | null, hooks: SetupHooks): Promise<SearchConsoleConnection> {
    const current = await deps.repository.read();
    if (!current) throw new SearchConsoleConnectError("Chưa đăng nhập Google cho Search Console.", "NOT_CONNECTED");
    const connection: SearchConsoleConnection = { ...current, steps: { ...current.steps }, lastRunAt: nowIso(), problem: null };
    const markDone = (step: SearchConsoleSetupStepId) => { connection.steps[step] = { done: true, at: connection.steps[step].done ? connection.steps[step].at : nowIso() }; };
    let step: SearchConsoleSetupStepId = "verify";
    try {
      const site = await deps.siteUrl();
      if (!site) throw new SearchConsoleConnectError("Chưa đặt địa chỉ website ở Cài đặt › Tên miền & SEO (ví dụ https://iorder.vn).", "NOT_CONNECTED");
      const propertyUrl = propertyUrlOf(site);
      const token = await accessToken();

      // 1. Đã là chủ sở hữu/toàn quyền của website thì không cần xác minh lại.
      let property = ownedProperty(await listSearchConsoleSites(deps.fetch, token), site);
      if (!property) {
        const code = await requestMetaVerificationCode(deps.fetch, token, propertyUrl);
        if (userId && await deps.saveVerificationCode(code, userId)) await hooks.refreshWebsite?.();
        await waitForTag(propertyUrl, code);
        await verifySiteOwnership(deps.fetch, token, propertyUrl);
      }
      markDone("verify");

      // 2. Thêm vào Search Console (không sao nếu đã có).
      step = "property";
      if (!property) {
        await addSearchConsoleSite(deps.fetch, token, propertyUrl);
        property = propertyUrl;
      }
      connection.property = property;
      markDone("property");

      // 3. Gửi sitemap.
      step = "sitemap";
      await submitSearchConsoleSitemap(deps.fetch, token, property, new URL("/sitemap.xml", site).toString());
      markDone("sitemap");
      connection.status = "connected";
    } catch (error) {
      connection.problem = explainSetupError(error, step);
      if (error instanceof GoogleOAuthError && error.code === "invalid_grant") connection.status = "needs_reconnect";
      deps.log("Search Console: chưa thiết lập xong.", { step, reason: error instanceof GoogleApiCallError ? error.reason ?? error.status : error instanceof Error ? error.name : "UNKNOWN" });
    }
    await deps.repository.save(connection, userId, "setup");
    return connection;
  }

  /** Chạy (lại) các bước tự động. Nhiều lần bấm cùng lúc dùng chung một lượt. Không ném lỗi Google: lỗi nằm ở `problem`. */
  function runSetup(userId: string | null, hooks: SetupHooks = {}) {
    running ??= setup(userId, hooks).finally(() => { running = null; });
    return running;
  }

  return { getStatus, startConnect, finishConnect, disconnect, runSetup, oauthSession };
}
