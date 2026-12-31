import { NextResponse } from "next/server";

import { writeLandingRelease } from "@iorder/shared/server/landing-sites/landing-sites.service";
import { landingRoute } from "@/lib/landing-route";
import { revalidatePath } from "@/lib/publish-cache-revalidation";

export const runtime = "nodejs";

// Đưa bản nháp lên mạng, hoặc quay lại một phiên bản cũ.
export const POST = landingRoute("xuất bản", async ({ request, id, administrator }) => {
  const site = await writeLandingRelease(id, await request.json(), administrator.userId);
  revalidatePath("/", "layout");
  return NextResponse.json({ site });
});
