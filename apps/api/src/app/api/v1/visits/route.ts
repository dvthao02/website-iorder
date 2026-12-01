import { NextResponse } from "next/server";
import { ZodError } from "zod";

import { recordPublicVisit } from "@iorder/shared/server/visits/visits.service";
import { logger } from "@iorder/shared/server/shared/logger";
import { getClientAddress } from "@/lib/client-address";
import { withRequestContext } from "@/lib/request-context";

export const runtime = "nodejs";

// Website gửi một tín hiệu nhỏ mỗi khi khách mở trang (visit-beacon). IP lấy từ header như luồng liên hệ, không tin nội dung gửi lên.
// Luôn trả 204 để trình duyệt không phải xử lý kết quả; lỗi ghi chỉ vào nhật ký lỗi.
async function handlePOST(request: Request) {
  let body: unknown;
  try { body = await request.json(); } catch { return new NextResponse(null, { status: 204 }); }
  try {
    await recordPublicVisit(body, {
      ipAddress: getClientAddress(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip")),
      userAgent: request.headers.get("user-agent"),
      country: request.headers.get("cf-ipcountry"),
    }, request.headers.get("x-forwarded-host") ?? request.headers.get("host"));
  } catch (error) {
    if (!(error instanceof ZodError)) logger.error("Không ghi được lượt truy cập.", { request, error });
  }
  return new NextResponse(null, { status: 204 });
}

export const POST = withRequestContext(handlePOST);
