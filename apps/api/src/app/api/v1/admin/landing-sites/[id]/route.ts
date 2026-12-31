import { NextResponse } from "next/server";

import { deleteLandingSite, getLandingSite, updateLandingSite } from "@iorder/shared/server/landing-sites/landing-sites.service";
import { getOriginalRequestHost } from "@iorder/shared/server/media/media-origin";
import { contentDeleteRequestSchema } from "@iorder/shared/server/shared/content-version";
import { landingRoute } from "@/lib/landing-route";
import { revalidatePath } from "@/lib/publish-cache-revalidation";

export const runtime = "nodejs";

export const GET = landingRoute("tải landing page", async ({ id }) => NextResponse.json({ site: await getLandingSite(id) }));

export const PUT = landingRoute("lưu cài đặt", async ({ request, id, administrator }) => {
  const site = await updateLandingSite(id, await request.json(), administrator.userId, [getOriginalRequestHost(request.headers)]);
  revalidatePath("/", "layout");
  return NextResponse.json({ site });
});

export const DELETE = landingRoute("xóa landing page", async ({ request, id, administrator }) => {
  const { expectedVersion } = contentDeleteRequestSchema.parse(await request.json());
  await deleteLandingSite(id, expectedVersion, administrator.userId);
  revalidatePath("/", "layout");
  return NextResponse.json({ deletedId: id });
});
