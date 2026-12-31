import { isInternalPath } from "../analytics/analytics.service";
import { getTrackedHostname } from "../analytics/tracked-hostname";
import { pruneVisits, recordVisit } from "./visits.repository";
import { visitBeaconSchema } from "./visits.contract";

// Trình thu thập và công cụ tự động không phải khách: không ghi để danh sách IP không ngập bot.
const automatedClient = /bot|crawl|spider|slurp|headless|lighthouse|pagespeed|monitor|uptime|curl|wget|python|httpclient|axios|node-fetch|undici|go-http|java\/|preview/i;

/** Bot, công cụ tự động hoặc trình tạo bản xem trước liên kết; User-Agent trống cũng không phải trình duyệt của khách. */
export const isAutomatedClient = (userAgent: string | null) => !userAgent?.trim() || automatedClient.test(userAgent);

export type VisitSource = { ipAddress: string | null; userAgent: string | null; country: string | null };

/** Chỉ giữ tên miền của trang trước đó; trang của chính website không phải nguồn. */
export function referrerHost(referrer: string | undefined, ownHost: string | null) {
  if (!referrer) return null;
  try {
    const host = new URL(referrer).hostname.replace(/^www\./, "").toLowerCase();
    const own = ownHost?.replace(/:\d+$/, "").replace(/^www\./, "").toLowerCase();
    return !host || host === own ? null : host.slice(0, 200);
  } catch {
    return null;
  }
}

/** Mã quốc gia hai chữ hợp lệ (Cloudflare dùng XX/T1 cho không rõ/Tor). */
export function countryCode(value: string | null) {
  const code = value?.trim().toUpperCase() ?? "";
  return /^[A-Z]{2}$/.test(code) && code !== "XX" && code !== "T1" ? code : null;
}

type Dependencies = { record: typeof recordVisit; prune: typeof pruneVisits; random: () => number; now: () => Date };
const defaults: Dependencies = { record: recordVisit, prune: pruneVisits, random: Math.random, now: () => new Date() };

/** Ghi một lượt truy cập từ tín hiệu của website. Trả `true` khi đã ghi; bỏ qua (false) khi thiếu IP hoặc user agent, là bot, là trang nội bộ, hoặc ở tên miền không được tính. Dữ liệu sai hình dạng ném lỗi Zod. */
export async function recordPublicVisit(input: unknown, source: VisitSource, ownHost: string | null, deps: Dependencies = defaults, trackedHostname: string | null = getTrackedHostname()) {
  const beacon = visitBeaconSchema.parse(input);
  // Có đặt tên miền được tính (ANALYTICS_HOSTNAME) thì lượt ở tên miền khác (localhost, IP LAN, tên miền dự phòng) không vào danh sách IP, cùng phạm vi với số liệu Umami.
  if (trackedHostname && beacon.host?.trim().toLowerCase() !== trackedHostname) return false;
  const userAgent = source.userAgent?.trim().slice(0, 400) || null;
  if (!source.ipAddress || !userAgent || automatedClient.test(userAgent) || isInternalPath(beacon.path)) return false;
  const now = deps.now();
  await deps.record({ ipAddress: source.ipAddress, userAgent, deviceModel: beacon.model ?? null, osVersion: beacon.osVersion ?? null, country: countryCode(source.country), referrerHost: referrerHost(beacon.referrer, ownHost), path: beacon.path }, now);
  // Dọn lượt quá hạn thỉnh thoảng (khoảng 1/100 lần ghi) thay vì cần tác vụ định kỳ riêng; lỗi dọn không làm hỏng lượt đang ghi.
  if (deps.random() < 0.01) await deps.prune(now).catch(() => undefined);
  return true;
}
