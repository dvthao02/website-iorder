import { NextResponse } from "next/server";

import { findLandingDraftFile, writeLandingFiles } from "@iorder/shared/server/landing-sites/landing-sites.service";
import { getStoredObject } from "@iorder/shared/server/media/storage";
import { landingFail, landingRoute } from "@/lib/landing-route";

export const runtime = "nodejs";

// Đọc một tệp của bản nháp để sửa hoặc tải về. Tệp do người vận hành đưa lên nên luôn trả dạng tải xuống, không bao giờ chạy như một trang ở tên miền CMS.
export const GET = landingRoute("đọc tệp", async ({ request, id }) => {
  const path = new URL(request.url).searchParams.get("path") ?? "";
  const { file, storageKey } = await findLandingDraftFile(id, path);
  const { Body } = await getStoredObject(storageKey);
  if (!Body) return landingFail("NOT_FOUND", "Tệp không còn trong kho.", 404);
  return new Response(Body.transformToWebStream(), {
    headers: { "content-type": "application/octet-stream", "content-length": String(file.size), "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(path.split("/").at(-1) ?? "tep")}`, "content-security-policy": "default-src 'none'; sandbox", "x-content-type-options": "nosniff", "cache-control": "private, no-store" },
  });
});

export const PATCH = landingRoute("lưu mã nguồn", async ({ request, id, administrator }) => NextResponse.json({ site: await writeLandingFiles(id, await request.json(), administrator.userId) }));
