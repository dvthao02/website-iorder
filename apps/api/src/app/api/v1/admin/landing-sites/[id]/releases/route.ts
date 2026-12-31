import { NextResponse } from "next/server";

import { writeLandingRelease } from "@iorder/shared/server/landing-sites/landing-sites.service";
import { landingRoute } from "@/lib/landing-route";
import { revalidatePath } from "@/lib/publish-cache-revalidation";

export const runtime = "nodejs";

// Đưa bản nháp lên mạng, quay lại một phiên bản cũ, hoặc xóa một phiên bản cũ.
export const POST = landingRoute("cập nhật phiên bản", async ({ request, id, administrator }) => {
  const site = await writeLandingRelease(id, await request.json(), administrator.userId);
  revalidatePath("/", "layout");
  return NextResponse.json({ site });
});
