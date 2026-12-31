import { NextResponse } from "next/server";

import { createLandingSite, listLandingSites } from "@iorder/shared/server/landing-sites/landing-sites.service";
import { getOriginalRequestHost } from "@iorder/shared/server/media/media-origin";
import { landingListRoute } from "@/lib/landing-route";
import { revalidatePath } from "@/lib/publish-cache-revalidation";

export const runtime = "nodejs";

export const GET = landingListRoute("tải danh sách", async () => NextResponse.json({ sites: await listLandingSites() }));

export const POST = landingListRoute("tạo landing page", async ({ request, administrator }) => {
  const site = await createLandingSite(await request.json(), administrator.userId, [getOriginalRequestHost(request.headers)]);
  revalidatePath("/", "layout");
  return NextResponse.json({ site }, { status: 201 });
});
