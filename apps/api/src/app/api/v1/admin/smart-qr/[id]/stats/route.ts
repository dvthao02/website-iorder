import { NextResponse } from "next/server";

import { parseDashboardRange } from "@iorder/shared/server/dashboard/dashboard-range";
import { getSmartQrStats } from "@iorder/shared/server/smart-qr/smart-qr.service";
import { smartQrRoute } from "@/lib/smart-qr-route";

export const runtime = "nodejs";

export const GET = smartQrRoute("tải thống kê mã QR", async ({ request, id }) => NextResponse.json({ stats: await getSmartQrStats(id, parseDashboardRange(new URL(request.url).searchParams.get("days"))) }));
