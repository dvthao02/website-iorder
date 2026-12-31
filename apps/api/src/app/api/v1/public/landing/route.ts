import { NextResponse } from "next/server";

import { getLandingRegistry } from "@iorder/shared/server/landing-sites/landing-sites.service";
import { logger } from "@iorder/shared/server/shared/logger";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Danh sách landing theo tên miền cho website (proxy.ts): tên miền, luật chuyển hướng và tên tệp của bản đang chạy.
export async function GET(request: Request) {
  try { return NextResponse.json(await getLandingRegistry(), { headers: { "cache-control": "no-store" } }); }
  catch (error) {
    logger.error("Không đọc được danh sách landing page.", { request, error });
    return NextResponse.json({ error: { code: "INTERNAL_ERROR", message: "Không đọc được danh sách landing page lúc này." } }, { status: 500 });
  }
}
