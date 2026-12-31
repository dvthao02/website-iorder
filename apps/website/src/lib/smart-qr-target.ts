import { smartQrHintParam, smartQrHintSchema, smartQrPathPrefix, smartQrPublicPath, smartQrSlugSchema, type SmartQrHint } from "@iorder/shared/server/smart-qr/smart-qr.contract";

// Phần thuần của việc quét Smart QR ở website: đọc địa chỉ và dựng trang dò iPad. Tách riêng để test không cần Next.

/** Slug trong địa chỉ /qr/<slug> (không phân biệt hoa thường); undefined khi không phải địa chỉ Smart QR, null khi slug sai dạng. */
export function smartQrSlugOf(pathname: string): string | null | undefined {
  const match = pathname.match(new RegExp(`^${smartQrPathPrefix}/([^/]+)$`, "i"));
  if (!match) return undefined;
  const slug = smartQrSlugSchema.safeParse(match[1].toLowerCase());
  return slug.success ? slug.data : null;
}

export function smartQrHintOf(params: URLSearchParams): SmartQrHint | null {
  const hint = smartQrHintSchema.safeParse(params.get(smartQrHintParam));
  return hint.success ? hint.data : null;
}

/** Trình duyệt tải trước trang khi khách chưa bấm: trả lời như thường nhưng không tính là một lượt quét. */
export const isPrefetch = (headers: Headers) => /prefetch|prerender/i.test(`${headers.get("sec-purpose") ?? ""} ${headers.get("purpose") ?? ""} ${headers.get("x-moz") ?? ""}`);

/**
 * Trang trung gian không có nội dung cho Safari tự xưng là máy Mac: iPad có màn hình cảm ứng (maxTouchPoints 5), máy Mac thì không (0).
 * Trang chỉ gọi lại đúng địa chỉ này kèm kết quả dò; đích vẫn do máy chủ chọn. `slug` đã qua smartQrSlugSchema nên an toàn khi chèn vào HTML.
 */
export function ipadDetectionPage(slug: string) {
  const next = (hint: SmartQrHint) => `${smartQrPublicPath(slug)}?${smartQrHintParam}=${hint}`;
  return `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>QR</title><script>location.replace(navigator.maxTouchPoints>1?"${next("ipad")}":"${next("mac")}")</script><noscript><meta http-equiv="refresh" content="0;url=${next("mac")}"></noscript></head><body></body></html>`;
}
