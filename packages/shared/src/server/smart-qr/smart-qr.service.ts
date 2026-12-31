import type { DashboardRange } from "../dashboard/dashboard-range";
import { mediaPath } from "../media/media-path";
import { getPublishingConfig } from "../settings/publishing.service";
import { hasDatabaseErrorCode } from "../shared/database-error";
import { logger } from "../shared/logger";
import { isAutomatedClient } from "../visits/visits.service";
import { defaultSmartQrStyle, pointsToSmartQr, smartQrCreateSchema, smartQrResolveRequestSchema, smartQrStyleSchema, smartQrUpdateSchema, type SmartQr, type SmartQrResolution, type SmartQrStats, type SmartQrValues } from "./smart-qr.contract";
import { countSmartQrScan, deleteSmartQrRow, findSmartQrRow, findSmartQrTarget, insertSmartQr, listSmartQrRows, listSmartQrScans, updateSmartQrRow } from "./smart-qr.repository";
import { detectSmartQrClient, resolveSmartQr } from "./smart-qr.resolve";
import { scanHour, statsWindow, summarizeScans } from "./smart-qr.stats";

/** Yêu cầu đúng hình thức nhưng không làm được; `message` hiện thẳng cho người vận hành, `field` là ô cần sửa. */
export class SmartQrError extends Error {
  constructor(message: string, readonly status: 400 | 404 | 409 = 400, readonly field?: string) { super(message); this.name = "SmartQrError"; }
}
const missing = () => new SmartQrError("Mã QR không còn trong CMS. Hãy tải lại trang.", 404);

type Found = NonNullable<Awaited<ReturnType<typeof findSmartQrRow>>>;

// Kiểu hiển thị hỏng (sửa tay trong DB) không được làm sập cả danh sách.
function styleOf(value: unknown) {
  const parsed = smartQrStyleSchema.safeParse(value);
  if (parsed.success) return parsed.data;
  logger.error("Kiểu hiển thị của Smart QR trong database không đúng cấu trúc.", { issues: parsed.error.issues.slice(0, 3).map((issue) => `${issue.path.join(".")}: ${issue.message}`) });
  return defaultSmartQrStyle;
}

function toSmartQr({ row, logoKey, scans }: Found): SmartQr {
  return {
    id: row.id, name: row.name, slug: row.slug, androidUrl: row.androidUrl, iosUrl: row.iosUrl, defaultUrl: row.defaultUrl, isEnabled: row.isEnabled,
    // Ảnh đã bị xóa khỏi thư viện thì coi như không có logo.
    logoMediaId: logoKey ? row.logoMediaId : null, logoUrl: logoKey ? mediaPath(logoKey) : null, style: styleOf(row.style),
    version: row.version, createdAt: row.createdAt.toISOString(), updatedAt: row.updatedAt.toISOString(), scans,
  };
}

export async function listSmartQrs(): Promise<SmartQr[]> {
  return (await listSmartQrRows()).map(toSmartQr);
}

export async function getSmartQr(id: string): Promise<SmartQr> {
  const found = await findSmartQrRow(id);
  if (!found) throw missing();
  return toSmartQr(found);
}

async function assertNoLoop(values: Pick<SmartQrValues, "androidUrl" | "iosUrl" | "defaultUrl">) {
  const { siteUrl } = await getPublishingConfig();
  for (const field of ["androidUrl", "iosUrl", "defaultUrl"] as const) {
    if (pointsToSmartQr(values[field], siteUrl)) throw new SmartQrError("Đích không được là một Smart QR khác của website vì sẽ tạo vòng lặp chuyển hướng.", 400, field);
  }
}

function rethrowDatabaseError(error: unknown): never {
  if (hasDatabaseErrorCode(error, "23505")) throw new SmartQrError("Slug này đã dùng cho một mã QR khác. Hãy chọn slug khác.", 409, "slug");
  if (hasDatabaseErrorCode(error, "23503")) throw new SmartQrError("Ảnh logo không còn trong thư viện. Hãy chọn ảnh khác.", 400, "logoMediaId");
  throw error;
}

export async function createSmartQr(raw: unknown, userId: string): Promise<SmartQr> {
  const values = smartQrCreateSchema.parse(raw);
  await assertNoLoop(values);
  return getSmartQr(await insertSmartQr(values, userId).catch(rethrowDatabaseError));
}

export async function updateSmartQr(id: string, raw: unknown, userId: string): Promise<SmartQr> {
  const { expectedVersion, values } = smartQrUpdateSchema.parse(raw);
  await assertNoLoop(values);
  if (!await updateSmartQrRow(id, values, expectedVersion, userId).catch(rethrowDatabaseError)) throw missing();
  return getSmartQr(id);
}

export async function deleteSmartQr(id: string, expectedVersion: number, userId: string) {
  if (!await deleteSmartQrRow(id, expectedVersion, userId)) throw missing();
}

export async function getSmartQrStats(id: string, days: DashboardRange, now = new Date()): Promise<SmartQrStats> {
  return summarizeScans(await listSmartQrScans(id, statsWindow(days, now).previousFrom), days, now);
}

// Trình tạo bản xem trước khi ai đó gửi link mã QR vào nhóm chat; isAutomatedClient không có vì chúng không chạy mã đếm lượt truy cập của website.
const linkPreviewer = /externalhit|facebookcatalog|meta-external|whatsapp\/|skypeuri/i;

type ResolveDependencies = { find: typeof findSmartQrTarget; count: typeof countSmartQrScan; now: () => Date };
const resolveDefaults: ResolveDependencies = { find: findSmartQrTarget, count: countSmartQrScan, now: () => new Date() };

/**
 * Đích cho một lượt quét, đọc thẳng database để thay đổi ở CMS có hiệu lực ngay. `recordScan` (nếu có) phải chạy sau khi đã trả lời khách nên việc đếm không làm chậm chuyển hướng.
 * Chỉ đếm theo giờ, hệ điều hành và loại thiết bị: không lưu IP, User-Agent hay bất cứ thứ gì nhận ra người quét.
 */
export async function resolveSmartQrScan(raw: unknown, deps: ResolveDependencies = resolveDefaults): Promise<{ resolution: SmartQrResolution; recordScan: (() => Promise<void>) | null }> {
  const { slug, userAgent, hint, countScan } = smartQrResolveRequestSchema.parse(raw);
  const target = await deps.find(slug);
  const client = detectSmartQrClient(userAgent, hint);
  const resolution = resolveSmartQr(target, client);
  // Bot và trình tạo bản xem trước vẫn được chuyển hướng nhưng không phải lượt quét.
  if (!target || resolution.outcome !== "redirect" || !countScan || isAutomatedClient(userAgent) || linkPreviewer.test(userAgent)) return { resolution, recordScan: null };
  const scan = { qrId: target.id, hour: scanHour(deps.now()), system: client.system, device: client.device };
  return { resolution, recordScan: () => deps.count(scan) };
}
