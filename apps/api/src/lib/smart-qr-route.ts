import { NextResponse } from "next/server";
import { z } from "zod";

import { getRequestAdministrator } from "@iorder/shared/server/auth/request-administrator";
import { ContentVersionConflictError } from "@iorder/shared/server/shared/content-version";
import { logger } from "@iorder/shared/server/shared/logger";
import { SmartQrError } from "@iorder/shared/server/smart-qr/smart-qr.service";
import { withRequestContext } from "./request-context";

// Khung chung của các route /api/v1/admin/smart-qr: phiên đăng nhập, mã trong địa chỉ và cách đổi lỗi thành { error: { code, message, field? } }.

const fail = (code: string, message: string, status: number, field?: string) => NextResponse.json({ error: { code, message, ...(field ? { field } : {}) } }, { status });
const statusCodes = { 400: "INVALID_INPUT", 404: "NOT_FOUND", 409: "CONFLICT" } as const;

function errorResponse(error: unknown, request: Request, doing: string) {
  if (error instanceof ContentVersionConflictError) return fail("VERSION_CONFLICT", error.message, 409);
  if (error instanceof SmartQrError) return fail(statusCodes[error.status], error.message, error.status, error.field);
  if (error instanceof z.ZodError) return fail("INVALID_INPUT", error.issues.find((issue) => issue.code === "custom")?.message ?? "Kiểm tra lại thông tin mã QR trước khi lưu.", 400);
  if (error instanceof SyntaxError) return fail("INVALID_INPUT", "Dữ liệu gửi lên không hợp lệ.", 400);
  logger.error(`Smart QR: không ${doing} được.`, { request, error });
  return fail("INTERNAL_ERROR", `Không ${doing} được lúc này. Vui lòng thử lại.`, 500);
}

/** `doing` là phần giữa câu báo lỗi, ví dụ "lưu mã QR". Route của danh sách không có mã trong địa chỉ nên nhận `id` rỗng. */
export function smartQrRoute(doing: string, handler: (input: { request: Request; id: string; userId: string }) => Promise<Response>) {
  return withRequestContext(async (request: Request, context: { params: Promise<{ id?: string } | undefined> }) => {
    const administrator = await getRequestAdministrator();
    if (!administrator) return fail("UNAUTHORIZED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", 401);
    // Route không có đoạn động thì Next trả params là undefined.
    const id = (await context.params)?.id;
    if (id !== undefined && !z.string().uuid().safeParse(id).success) return fail("NOT_FOUND", "Không tìm thấy mã QR.", 404);
    try { return await handler({ request, id: id ?? "", userId: administrator.userId }); }
    catch (error) { return errorResponse(error, request, doing); }
  });
}
