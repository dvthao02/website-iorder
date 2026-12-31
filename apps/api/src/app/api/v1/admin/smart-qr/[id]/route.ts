import { NextResponse } from "next/server";
import { z } from "zod";

import { deleteSmartQr, getSmartQr, updateSmartQr } from "@iorder/shared/server/smart-qr/smart-qr.service";
import { smartQrRoute } from "@/lib/smart-qr-route";

export const runtime = "nodejs";

export const GET = smartQrRoute("tải mã QR", async ({ id }) => NextResponse.json({ code: await getSmartQr(id) }));
export const PUT = smartQrRoute("lưu mã QR", async ({ request, id, userId }) => NextResponse.json({ code: await updateSmartQr(id, await request.json(), userId) }));
export const DELETE = smartQrRoute("xóa mã QR", async ({ request, id, userId }) => {
  // Bắt buộc phiên bản: tab cũ không được xóa mã vừa bị người khác sửa.
  const expectedVersion = z.string().regex(/^\d+$/).transform(Number).parse(new URL(request.url).searchParams.get("expectedVersion"));
  await deleteSmartQr(id, expectedVersion, userId);
  return NextResponse.json({ deletedId: id });
});
