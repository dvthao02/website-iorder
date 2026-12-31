import { landingRegistrySchema, type LandingRegistry } from "@iorder/shared/server/landing-sites/landing-sites.contract";
import { serverOriginHeaders } from "@iorder/shared/server/publishing/cache-invalidation";
import { logger } from "@iorder/shared/server/shared/logger";

// Danh sách landing page theo tên miền (proevc.vn…). Proxy hỏi ở mọi yêu cầu nên giữ trong bộ nhớ: dùng bản đang có, hết hạn thì tải lại phía sau; CMS báo
// thay đổi thì lượt kế tiếp đợi bản mới. Backend lỗi thì dùng tiếp bản cũ, chưa có bản nào thì coi như không có landing để website iOrder vẫn chạy.

const empty: LandingRegistry = { websiteOrigin: null, sites: [] };

export function createLandingRegistryCache({ load, now = Date.now, ttlMs = 30_000, retryMs = 5_000, onError }: { load: () => Promise<LandingRegistry>; now?: () => number; ttlMs?: number; retryMs?: number; onError?: (error: unknown) => void }) {
  let value: LandingRegistry | null = null;
  let expiresAt = 0;
  let stale = false;
  let pending: Promise<LandingRegistry> | null = null;

  function refresh() {
    if (pending) return pending;
    stale = false;
    const current: Promise<LandingRegistry> = load()
      // Lượt đã bị clear() bỏ thì không được ghi đè dữ liệu mới hơn.
      .then((next) => { if (pending === current) { value = next; expiresAt = now() + ttlMs; } return next; }, (error: unknown) => { onError?.(error); if (pending === current) expiresAt = now() + retryMs; return value ?? empty; })
      .finally(() => { if (pending === current) pending = null; });
    pending = current;
    return current;
  }

  return {
    async get(): Promise<LandingRegistry> {
      if (stale) return refresh();
      if (expiresAt > now()) return value ?? empty;
      const next = refresh();
      return value ?? next;
    },
    /** Dữ liệu vừa đổi ở CMS: bỏ cả lượt tải đang chạy dở (có thể đã đọc dữ liệu cũ). */
    clear() { stale = true; pending = null; },
  };
}

const backendUrl = (process.env.BACKEND_URL ?? "http://localhost:3002").replace(/\/$/, "");
async function readRegistry(path: string): Promise<LandingRegistry | null> {
  const response = await fetch(`${backendUrl}/api/v1/public/landing${path}`, { cache: "no-store", headers: serverOriginHeaders(process.env.PUBLISH_WEB_REVALIDATE_SECRET), signal: AbortSignal.timeout(3_000) });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Backend trả mã ${response.status} khi đọc danh sách landing page.`);
  return landingRegistrySchema.parse(await response.json());
}

// Proxy và route /api/internal/revalidate được đóng gói riêng, không dùng chung biến module; globalThis thì chung một tiến trình.
const storeKey = Symbol.for("iorder.website.landingRegistry");
function registryCache() {
  const store = globalThis as unknown as Record<symbol, ReturnType<typeof createLandingRegistryCache> | undefined>;
  return (store[storeKey] ??= createLandingRegistryCache({ load: async () => await readRegistry("") ?? empty, onError: (error) => logger.warn("Không đọc được danh sách landing page; dùng dữ liệu đang có.", { error }) }));
}
export const getLandingRegistry = () => registryCache().get();
export const clearLandingRegistry = () => registryCache().clear();

/** Bản nháp theo token xem trước. Tệp con của trang (ảnh, css…) dùng lại kết quả vài giây; mở lại trang thì luôn đọc bản mới. */
const previews = new Map<string, { expiresAt: number; value: Promise<LandingRegistry | null> }>();
export function getLandingPreview(token: string, fresh: boolean): Promise<LandingRegistry | null> {
  const hit = previews.get(token);
  if (hit && !fresh && hit.expiresAt > Date.now()) return hit.value;
  const value = readRegistry(`/preview?token=${encodeURIComponent(token)}`);
  previews.delete(token);
  previews.set(token, { expiresAt: Date.now() + 15_000, value });
  while (previews.size > 20) previews.delete(previews.keys().next().value as string);
  value.catch(() => { if (previews.get(token)?.value === value) previews.delete(token); });
  return value;
}
