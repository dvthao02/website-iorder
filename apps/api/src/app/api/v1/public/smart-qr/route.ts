import { after, NextResponse } from "next/server";
import { ZodError } from "zod";

import { logger } from "@iorder/shared/server/shared/logger";
import { resolveSmartQrScan } from "@iorder/shared/server/smart-qr/smart-qr.service";
import { withRequestContext } from "@/lib/request-context";

export const runtime = "nodejs";

// Website hỏi đích cho một lượt quét /qr/<slug>. Lượt quét được đếm sau khi đã trả lời, nên khách không phải chờ và lỗi đếm không làm hỏng chuyển hướng.
async function handlePOST(request: Request) {
  try {
    const { resolution, recordScan } = await resolveSmartQrScan(await request.json());
    if (recordScan) after(() => recordScan().catch((error: unknown) => logger.error("Không đếm được lượt quét Smart QR.", { request, error })));
    return NextResponse.json(resolution, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof ZodError || error instanceof SyntaxError) return NextResponse.json({ error: { code: "INVALID_INPUT", message: "Yêu cầu quét mã QR không hợp lệ." } }, { status: 400 });
    logger.error("Không tra được Smart QR.", { request, error });
    return NextResponse.json({ error: { code: "INTERNAL_ERROR", message: "Không thể mở mã QR lúc này." } }, { status: 500 });
  }
}

export const POST = withRequestContext(handlePOST);
