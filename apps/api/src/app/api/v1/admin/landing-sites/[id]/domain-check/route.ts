import { NextResponse } from "next/server";

import { checkLandingDomain, getLandingTarget } from "@iorder/shared/server/landing-sites/landing-domain.service";
import { landingRoute } from "@/lib/landing-route";
import { refreshPublicWebsiteNow, revalidatePath } from "@/lib/publish-cache-revalidation";

export const runtime = "nodejs";

/** Địa chỉ website iOrder đang dùng, để hướng dẫn bản ghi DNS cần tạo. */
export const GET = landingRoute("tra địa chỉ máy chủ", async () => NextResponse.json({ target: await getLandingTarget() }));

export const POST = landingRoute("kiểm tra tên miền", async ({ id }) => {
  // Website phải biết tên miền vừa lưu thì mới trả lời đúng lượt gọi thử.
  await refreshPublicWebsiteNow();
  const check = await checkLandingDomain(id);
  revalidatePath("/", "layout");
  return NextResponse.json({ check });
});
