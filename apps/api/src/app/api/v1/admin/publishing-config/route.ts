import { NextResponse } from "next/server";
import { revalidatePath } from "@/lib/publish-cache-revalidation";
import { z } from "zod";
import { getRequestAdministrator } from "@iorder/shared/server/auth/request-administrator";
import { getPublishingConfigWithVersion, updatePublishingConfig } from "@iorder/shared/server/settings/publishing.service";
import { ContentVersionConflictError, versionedWriteRequestSchema } from "@iorder/shared/server/shared/content-version";
import { withRequestContext } from "@/lib/request-context";
import { publicSiteUrlProblem } from "@iorder/shared/server/settings/publishing.contract";
import { logger } from "@iorder/shared/server/shared/logger";

const fail = (code: string, message: string, status: number) => NextResponse.json({ error: { code, message } }, { status });

async function handleGET() {
  const user = await getRequestAdministrator();
  if (!user) return fail("UNAUTHORIZED", "Vui lòng đăng nhập lại.", 401);
  return NextResponse.json(await getPublishingConfigWithVersion());
}
async function handlePUT(request: Request) {
  const user = await getRequestAdministrator();
  if (!user) return fail("UNAUTHORIZED", "Vui lòng đăng nhập lại.", 401);
  try {
    const { values, expectedVersion } = versionedWriteRequestSchema.parse(await request.json());
    const siteUrl = values && typeof values === "object" && "siteUrl" in values && typeof values.siteUrl === "string" ? values.siteUrl : null;
    const sameAsCms = publicSiteUrlProblem(siteUrl, request.headers.get("origin"));
    if (sameAsCms) return fail("SITE_URL_IS_CMS", sameAsCms, 400);
    const result = await updatePublishingConfig(values, user.userId, expectedVersion);
    revalidatePath("/", "layout");
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof ContentVersionConflictError) return fail("VERSION_CONFLICT", error.message, 409);
    if (error instanceof z.ZodError || error instanceof SyntaxError) return fail("INVALID_INPUT", "Kiểm tra URL website, tiêu đề, mô tả và ảnh chia sẻ trước khi lưu.", 400);
    logger.error("Không lưu được cấu hình xuất bản.", { request, error });
    return fail("INTERNAL_ERROR", "Không thể lưu cấu hình xuất bản lúc này.", 500);
  }
}

export const GET = withRequestContext(handleGET);
export const PUT = withRequestContext(handlePUT);
