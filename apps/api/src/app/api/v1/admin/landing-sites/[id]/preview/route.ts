import { NextResponse } from "next/server";

import { issueLandingPreview } from "@iorder/shared/server/landing-sites/landing-sites.service";
import { landingRoute } from "@/lib/landing-route";

export const runtime = "nodejs";

export const POST = landingRoute("tạo liên kết xem trước", async ({ id }) => NextResponse.json(await issueLandingPreview(id)));
