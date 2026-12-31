import { z } from "zod";

import { landingShaSchema } from "@iorder/shared/server/landing-sites/landing-sites.contract";
import { landingStorageKey } from "@iorder/shared/server/landing-sites/landing-sites.service";
import { getStoredObject } from "@iorder/shared/server/media/storage";
import { logger } from "@iorder/shared/server/shared/logger";

export const runtime = "nodejs";

const paramsSchema = z.object({ siteId: z.string().uuid(), sha256: landingShaSchema });
const statusOf = (error: unknown) => (error as { $metadata?: { httpStatusCode?: number } } | null)?.$metadata?.httpStatusCode;

// Nội dung tệp theo mã băm, cho website đọc rồi tự gắn kiểu nội dung. Đường này cũng mở được qua tên miền CMS nên luôn trả dạng tải xuống kèm sandbox:
// mã HTML/JS của landing không bao giờ chạy ở tên miền CMS.
export async function GET(request: Request, { params }: { params: Promise<{ siteId: string; sha256: string }> }) {
  const parsed = paramsSchema.safeParse(await params);
  if (!parsed.success) return new Response("Not found", { status: 404 });
  const range = /^bytes=\d*-\d*$/.exec(request.headers.get("range") ?? "")?.[0];
  try {
    const object = await getStoredObject(landingStorageKey(parsed.data.siteId, parsed.data.sha256), range);
    if (!object.Body) return new Response("Not found", { status: 404 });
    return new Response(object.Body.transformToWebStream(), {
      status: object.ContentRange ? 206 : 200,
      headers: {
        "content-type": "application/octet-stream", "content-disposition": "attachment", "content-security-policy": "default-src 'none'; sandbox", "x-content-type-options": "nosniff",
        "cache-control": "public, max-age=31536000, immutable", "accept-ranges": "bytes",
        ...(object.ContentLength === undefined ? {} : { "content-length": String(object.ContentLength) }), ...(object.ContentRange ? { "content-range": object.ContentRange } : {}),
      },
    });
  } catch (error) {
    if (statusOf(error) === 404) return new Response("Not found", { status: 404 });
    if (statusOf(error) === 416) return new Response(null, { status: 416 });
    logger.error("Không đọc được tệp landing page từ kho.", { request, error });
    return new Response("Error", { status: 500 });
  }
}
