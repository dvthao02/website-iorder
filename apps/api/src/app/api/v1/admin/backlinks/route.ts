import { NextResponse } from "next/server";
import { z } from "zod";

import { getRequestAdministrator } from "@iorder/shared/server/auth/request-administrator";
import { backlinkWriteRequestSchema } from "@iorder/shared/server/backlinks/backlinks.contract";
import { BacklinkDuplicateError, deleteBacklink, listBacklinks, writeBacklink } from "@iorder/shared/server/backlinks/backlinks.service";
import { ContentVersionConflictError } from "@iorder/shared/server/shared/content-version";
import { logger } from "@iorder/shared/server/shared/logger";
import { withRequestContext } from "@/lib/request-context";

export const runtime = "nodejs";

const fail = (code: string, message: string, status: number) => NextResponse.json({ error: { code, message } }, { status });

// Sổ theo dõi backlink (CMS › Backlink): xem = settings.view; thêm/sửa/xóa = settings.update (ánh xạ ở admin-permission.ts).
async function handleGET(request: Request) {
  if (!await getRequestAdministrator()) return fail("UNAUTHORIZED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", 401);
  try { return NextResponse.json({ items: await listBacklinks() }); }
  catch (error) {
    logger.error("Không đọc được danh sách backlink.", { request, error });
    return fail("INTERNAL_ERROR", "Không tải được danh sách backlink lúc này.", 500);
  }
}

async function handlePOST(request: Request) {
  const administrator = await getRequestAdministrator();
  if (!administrator) return fail("UNAUTHORIZED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", 401);
  try {
    const body = backlinkWriteRequestSchema.parse(await request.json());
    return NextResponse.json({ item: await writeBacklink(body.id, body.values, administrator.userId, body.expectedVersion) });
  } catch (error) {
    if (error instanceof ContentVersionConflictError) return fail("VERSION_CONFLICT", error.message, 409);
    if (error instanceof BacklinkDuplicateError) return fail("DUPLICATE", error.message, 409);
    if (error instanceof z.ZodError) return fail("INVALID_INPUT", error.issues[0]?.message ?? "Kiểm tra trang nguồn, trang đích và ngày kiểm tra.", 400);
    if (error instanceof SyntaxError) return fail("INVALID_INPUT", "Dữ liệu gửi lên không hợp lệ.", 400);
    logger.error("Không lưu được backlink.", { request, error });
    return fail("INTERNAL_ERROR", "Không lưu được backlink lúc này.", 500);
  }
}

async function handleDELETE(request: Request) {
  const administrator = await getRequestAdministrator();
  if (!administrator) return fail("UNAUTHORIZED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", 401);
  const url = new URL(request.url);
  const id = z.string().uuid().safeParse(url.searchParams.get("id"));
  const version = z.coerce.number().int().nonnegative().optional().safeParse(url.searchParams.get("expectedVersion") ?? undefined);
  if (!id.success || !version.success) return fail("INVALID_INPUT", "Thiếu mã backlink cần xóa.", 400);
  try {
    if (!await deleteBacklink(id.data, administrator.userId, version.data)) return fail("NOT_FOUND", "Backlink không còn trong danh sách.", 404);
    return NextResponse.json({ deletedId: id.data });
  } catch (error) {
    if (error instanceof ContentVersionConflictError) return fail("VERSION_CONFLICT", error.message, 409);
    logger.error("Không xóa được backlink.", { request, error });
    return fail("INTERNAL_ERROR", "Không xóa được backlink lúc này.", 500);
  }
}

export const GET = withRequestContext(handleGET);
export const POST = withRequestContext(handlePOST);
export const DELETE = withRequestContext(handleDELETE);
