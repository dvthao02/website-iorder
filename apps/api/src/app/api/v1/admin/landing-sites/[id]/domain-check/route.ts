import { NextResponse } from "next/server";

import { checkLandingDomain } from "@iorder/shared/server/landing-sites/landing-domain.service";
import { landingRoute } from "@/lib/landing-route";
import { refreshPublicWebsiteNow, revalidatePath } from "@/lib/publish-cache-revalidation";

export const runtime = "nodejs";

export const POST = landingRoute("kiểm tra tên miền", async ({ id }) => {
  // Website phải biết tên miền vừa lưu thì mới trả lời đúng lượt gọi thử.
  await refreshPublicWebsiteNow();
  const check = await checkLandingDomain(id);
  revalidatePath("/", "layout");
  return NextResponse.json({ check });
});
