import { NextResponse } from "next/server";

import { createSmartQr, listSmartQrs } from "@iorder/shared/server/smart-qr/smart-qr.service";
import { smartQrRoute } from "@/lib/smart-qr-route";

export const runtime = "nodejs";

export const GET = smartQrRoute("tải danh sách mã QR", async () => NextResponse.json({ codes: await listSmartQrs() }));
export const POST = smartQrRoute("tạo mã QR", async ({ request, userId }) => NextResponse.json({ code: await createSmartQr(await request.json(), userId) }, { status: 201 }));
