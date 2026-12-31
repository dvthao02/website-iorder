import { NextResponse } from "next/server";

import { getLandingPreview } from "@iorder/shared/server/landing-sites/landing-sites.service";
import { logger } from "@iorder/shared/server/shared/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Bản nháp của một landing theo token xem trước (CMS cấp, hết hạn sau 1 giờ).
export async function GET(request: Request) {
  try {
    const preview = await getLandingPreview(new URL(request.url).searchParams.get("token") ?? "");
    return preview ? NextResponse.json(preview, { headers: { "cache-control": "no-store" } }) : NextResponse.json({ error: { code: "NOT_FOUND", message: "Liên kết xem trước đã hết hạn." } }, { status: 404 });
  } catch (error) {
    logger.error("Không đọc được bản xem trước landing page.", { request, error });
    return NextResponse.json({ error: { code: "INTERNAL_ERROR", message: "Không đọc được bản xem trước lúc này." } }, { status: 500 });
  }
}
