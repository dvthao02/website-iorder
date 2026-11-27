import { NextResponse } from "next/server";
import { z } from "zod";

import { isSuperAdmin } from "@iorder/shared/server/auth/permissions";
import { getRequestAdministrator } from "@iorder/shared/server/auth/request-administrator";
import { appendBackupChunk, BackupUploadError } from "@iorder/shared/server/backup/backup-upload";
import { backupUploadChunkBytes, backupUploadIdSchema } from "@iorder/shared/server/backup/backup-upload-contract";
import { logger } from "@iorder/shared/server/shared/logger";
import { forbiddenResponse } from "@/lib/admin-access";
import { withRequestContext } from "@/lib/request-context";

export const runtime = "nodejs";

const fail = (code: string, message: string, status: number) => NextResponse.json({ error: { code, message } }, { status });
const querySchema = z.object({ id: backupUploadIdSchema, offset: z.coerce.number().int().min(0) });
const statusOf = { INVALID_INPUT: 400, NOT_FOUND: 404, CONFLICT: 409, PAYLOAD_TOO_LARGE: 413 } as const;

// Một mảnh (tối đa backupUploadChunkBytes) của tệp đang tải lên. Mở phiên đã đòi mật khẩu ở POST /api/v1/admin/backup; ở đây mã phiên (48 ký tự
// ngẫu nhiên, gắn với tài khoản đã mở) là bằng chứng. Proxy đã chặn người không phải Super Admin (module system không có action "update"), kiểm lại
// ở route như tải bản sao lưu về vì đây cũng là đường ghi dữ liệu vào máy chủ. Mảnh nhỏ hơn mức 10 MB Next đệm cho request qua proxy.ts.
async function handlePUT(request: Request) {
  const administrator = await getRequestAdministrator();
  if (!administrator) return fail("UNAUTHORIZED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", 401);
  if (!isSuperAdmin(administrator)) return forbiddenResponse("Chỉ Super Admin tải được bản sao lưu lên.");
  const query = querySchema.safeParse(Object.fromEntries(new URL(request.url).searchParams));
  if (!query.success) return fail("INVALID_INPUT", "Yêu cầu không hợp lệ.", 400);
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > backupUploadChunkBytes) return fail("PAYLOAD_TOO_LARGE", "Mảnh tải lên quá lớn.", 413);
  try {
    const data = Buffer.from(await request.arrayBuffer());
    const progress = await appendBackupChunk({ id: query.data.id, userId: administrator.userId, offset: query.data.offset, data });
    return NextResponse.json(progress, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof BackupUploadError) return fail(error.code, error.message, statusOf[error.code]);
    logger.error("Không ghi được mảnh tải bản sao lưu lên.", { request, error });
    return fail("INTERNAL_ERROR", "Không ghi được dữ liệu tải lên. Vui lòng thử lại.", 500);
  }
}

export const PUT = withRequestContext(handlePUT);
