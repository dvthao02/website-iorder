import { NextResponse } from "next/server";

import { landingMaxFileBytes } from "@iorder/shared/server/landing-sites/landing-sites.contract";
import { storeLandingBlob } from "@iorder/shared/server/landing-sites/landing-sites.service";
import { landingFail, landingRoute } from "@/lib/landing-route";
import { readUploadForm } from "@/lib/read-upload";

export const runtime = "nodejs";

// Tải nội dung tệp lên trước (trường `files`, nhiều tệp mỗi lượt, tổng ≤ 8 MB); danh sách tệp của landing chỉ đổi khi gọi PATCH /files.
export const POST = landingRoute("tải tệp lên", async ({ request, id }) => {
  const upload = await readUploadForm(request, landingMaxFileBytes + 256 * 1024, "Mỗi lượt tải lên tối đa 8 MB.");
  if (!upload.ok) return landingFail(upload.code, upload.message, upload.code === "PAYLOAD_TOO_LARGE" ? 413 : 400);
  const files = upload.form.getAll("files").filter((item): item is File => item instanceof File);
  if (!files.length) return landingFail("INVALID_INPUT", "Chưa chọn tệp tải lên.", 400);
  const blobs = [];
  for (const file of files) blobs.push(await storeLandingBlob(id, new Uint8Array(await file.arrayBuffer())));
  return NextResponse.json({ blobs }, { status: 201 });
});
