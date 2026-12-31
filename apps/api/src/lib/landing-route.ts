import { NextResponse } from "next/server";
import { z } from "zod";

import { getRequestAdministrator } from "@iorder/shared/server/auth/request-administrator";
import { LandingSiteError } from "@iorder/shared/server/landing-sites/landing-sites.service";
import { ContentVersionConflictError } from "@iorder/shared/server/shared/content-version";
import { logger } from "@iorder/shared/server/shared/logger";
import { withRequestContext } from "./request-context";

// Khung chung của các route /api/v1/admin/landing-sites: phiên đăng nhập, mã landing trong địa chỉ và cách đổi lỗi thành { error: { code, message } }.

export const landingFail = (code: string, message: string, status: number) => NextResponse.json({ error: { code, message } }, { status });

function landingErrorResponse(error: unknown, request: Request, doing: string) {
  if (error instanceof ContentVersionConflictError) return landingFail("VERSION_CONFLICT", error.message, 409);
  if (error instanceof LandingSiteError) return landingFail(error.status === 404 ? "NOT_FOUND" : error.status === 409 ? "CONFLICT" : "INVALID_INPUT", error.message, error.status);
  if (error instanceof z.ZodError) return landingFail("INVALID_INPUT", error.issues[0]?.message ?? "Dữ liệu gửi lên không hợp lệ.", 400);
  if (error instanceof SyntaxError) return landingFail("INVALID_INPUT", "Dữ liệu gửi lên không hợp lệ.", 400);
  logger.error(`Landing page: không ${doing} được.`, { request, error });
  return landingFail("INTERNAL_ERROR", `Không ${doing} được lúc này. Vui lòng thử lại.`, 500);
}

type Context = { params: Promise<{ id: string }> };
type Administrator = NonNullable<Awaited<ReturnType<typeof getRequestAdministrator>>>;
type Handler = (input: { request: Request; id: string; administrator: Administrator }) => Promise<Response>;

/** Route của một landing (/[id]/…). `doing` là phần giữa câu báo lỗi, ví dụ "lưu cài đặt". */
export function landingRoute(doing: string, handler: Handler) {
  return withRequestContext(async (request: Request, context: Context) => {
    const administrator = await getRequestAdministrator();
    if (!administrator) return landingFail("UNAUTHORIZED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", 401);
    const id = z.string().uuid().safeParse((await context.params).id);
    if (!id.success) return landingFail("NOT_FOUND", "Không tìm thấy landing page.", 404);
    try { return await handler({ request, id: id.data, administrator }); }
    catch (error) { return landingErrorResponse(error, request, doing); }
  });
}

/** Route của cả danh sách (không có mã trong địa chỉ). */
export function landingListRoute(doing: string, handler: (input: { request: Request; administrator: Administrator }) => Promise<Response>) {
  return withRequestContext(async (request: Request) => {
    const administrator = await getRequestAdministrator();
    if (!administrator) return landingFail("UNAUTHORIZED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", 401);
    try { return await handler({ request, administrator }); }
    catch (error) { return landingErrorResponse(error, request, doing); }
  });
}
