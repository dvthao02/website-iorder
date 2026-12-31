import { z } from "zod";

// Proxy quyết định tệp nào được trả rồi chuyển sang route /landing-host qua một tiêu đề nội bộ. Proxy luôn xóa tiêu đề này của khách và chặn mở thẳng
// /landing-host, nên route tin được giá trị nhận vào.
export const landingTargetHeader = "x-iorder-landing-target";
export const landingHostRoute = "/landing-host";
export const landingPreviewPrefix = "/landing-preview";

const targetSchema = z.object({ siteId: z.string().uuid(), path: z.string(), sha256: z.string().regex(/^[0-9a-f]{64}$/), size: z.number().int().nonnegative(), status: z.union([z.literal(200), z.literal(404)]), /** Tiền tố địa chỉ khi đang xem trước. */ previewPrefix: z.string().optional() });
export type LandingTarget = z.infer<typeof targetSchema>;

/** Tiêu đề HTTP chỉ nhận ký tự ASCII nên mã hóa cả gói (tên tệp có thể là tiếng Việt). */
export const writeLandingTarget = (target: LandingTarget) => encodeURIComponent(JSON.stringify(target));
export function readLandingTarget(raw: string | null): LandingTarget | null {
  if (!raw) return null;
  try { return targetSchema.parse(JSON.parse(decodeURIComponent(raw))); } catch { return null; }
}
