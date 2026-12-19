import { NextResponse } from "next/server";
import { z } from "zod";

import { CurrentPasswordMismatchError } from "@iorder/shared/server/auth/account.contract";
import { confirmOwnPassword } from "@iorder/shared/server/auth/account.service";
import { LoginRateLimitError } from "@iorder/shared/server/auth/login-throttle";
import { getRequestAdministrator } from "@iorder/shared/server/auth/request-administrator";
import { backupKeepSchema, updateBackupKeep } from "@iorder/shared/server/backup/backup-retention";
import { cancelBackupUpload } from "@iorder/shared/server/backup/backup-upload";
import { backupUploadIdSchema, backupUploadPasswordSchema, backupUploadStartSchema } from "@iorder/shared/server/backup/backup-upload-contract";
import { backupStampSchema, clearBackupHistory, getBackupOverview } from "@iorder/shared/server/backup/backup-status";
import { deleteLocalBackup, finishLocalBackupUpload, isNightlyBackupScheduled, isNightlyScheduleSupported, isOneClickBackupSupported, listLocalBackups, runLocalBackup, restoreLocalBackup, scheduleNightlyBackup, startLocalBackupUpload, unscheduleNightlyBackup } from "@iorder/shared/server/backup/local-ops";
import { ContentVersionConflictError, expectedVersionSchema } from "@iorder/shared/server/shared/content-version";
import { logger } from "@iorder/shared/server/shared/logger";
import { getClientAddress } from "@/lib/client-address";
import { withRequestContext } from "@/lib/request-context";

export const runtime = "nodejs";

const fail = (code: string, message: string, status: number) => NextResponse.json({ error: { code, message } }, { status });

async function handleGET(request: Request) {
  const administrator = await getRequestAdministrator();
  if (!administrator) return fail("UNAUTHORIZED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", 401);
  try {
    // local: các bản sao lưu đang nằm trên đĩa máy này (null khi database không chạy cục bộ, CMS ẩn mục tương ứng).
    const [backup, scheduled, local] = await Promise.all([getBackupOverview(), isNightlyBackupScheduled().catch(() => false), listLocalBackups()]);
    // oneClick: nút Sao lưu ngay và phục hồi dùng được (database ở localhost, hoặc Backend trong Docker đã gắn thư mục sao lưu).
    // scheduleSupported: bật/tắt lịch hằng đêm từ CMS chỉ làm được khi Backend chạy thẳng trên máy Windows; trong Docker đăng ký bằng pnpm backup:schedule.
    return NextResponse.json({ backup, scheduled, local, oneClick: isOneClickBackupSupported(), scheduleSupported: isNightlyScheduleSupported() });
  } catch (error) {
    logger.error("Không đọc được trạng thái sao lưu.", { request, error });
    return fail("INTERNAL_ERROR", "Không đọc được trạng thái sao lưu. Vui lòng thử lại.", 500);
  }
}

// restore và upload-start ghi đè hoặc đưa dữ liệu vào hệ thống nên đòi thêm mật khẩu của chính tài khoản Super Admin đang đăng nhập
// (phiên bị lộ một mình không đủ). upload-finish/upload-cancel không cần: chỉ dùng được với mã phiên do upload-start cấp cho đúng tài khoản đó.
const bodySchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("run") }),
  z.object({ action: z.literal("restore"), stamp: backupStampSchema, password: backupUploadPasswordSchema }),
  z.object({ action: z.literal("upload-start") }).merge(backupUploadStartSchema),
  z.object({ action: z.literal("upload-finish"), uploadId: backupUploadIdSchema }),
  z.object({ action: z.literal("upload-cancel"), uploadId: backupUploadIdSchema }),
  z.object({ action: z.literal("delete"), stamp: backupStampSchema }),
  z.object({ action: z.literal("clear-history") }),
  z.object({ action: z.literal("set-keep"), keep: backupKeepSchema, expectedVersion: expectedVersionSchema }),
  z.object({ action: z.literal("schedule-on") }),
  z.object({ action: z.literal("schedule-off") }),
]);

/** null nếu mật khẩu đúng; không thì phản hồi lỗi để trả thẳng cho CMS (sai mật khẩu 400, nhập sai quá nhiều 429). */
async function rejectedPassword(request: Request, administrator: NonNullable<Awaited<ReturnType<typeof getRequestAdministrator>>>, password: string) {
  try {
    await confirmOwnPassword(administrator, password, getClientAddress(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip")));
    return null;
  } catch (error) {
    if (error instanceof CurrentPasswordMismatchError) {
      logger.warn("Sai mật khẩu xác nhận thao tác sao lưu.", { request, userId: administrator.userId });
      return fail("INVALID_PASSWORD", "Mật khẩu không đúng. Hãy nhập mật khẩu của tài khoản bạn đang đăng nhập.", 400);
    }
    if (error instanceof LoginRateLimitError) {
      const response = fail("RATE_LIMITED", "Nhập sai quá nhiều lần. Vui lòng thử lại sau ít phút.", 429);
      response.headers.set("retry-after", String(error.retryAfterSeconds));
      return response;
    }
    logger.error("Không xác nhận được mật khẩu cho thao tác sao lưu.", { request, error });
    return fail("INTERNAL_ERROR", "Không xác nhận được mật khẩu lúc này. Vui lòng thử lại.", 500);
  }
}

type BackupBody = z.infer<typeof bodySchema>;
type ActionContext = { request: Request; administrator: NonNullable<Awaited<ReturnType<typeof getRequestAdministrator>>> };
type ActionHandlers = { [A in BackupBody["action"]]: (body: Extract<BackupBody, { action: A }>, context: ActionContext) => Promise<NextResponse> };

/** Lỗi tải bản sao lưu lên: bị từ chối (file sai, quá lớn…) là 400, còn lại là lỗi máy chủ và được ghi nhật ký. */
function uploadFailure(request: Request, result: { refused?: boolean; message: string }, logMessage: string) {
  if (!result.refused) logger.error(logMessage, { request, error: new Error(result.message) });
  return fail(result.refused ? "UPLOAD_REFUSED" : "UPLOAD_FAILED", result.message, result.refused ? 400 : 500);
}

const backupActions: ActionHandlers = {
  run: async (_body, { administrator }) => {
    const result = await runLocalBackup(administrator.userId);
    return result.ok ? NextResponse.json(result) : fail("BACKUP_FAILED", result.message, 500);
  },
  "upload-start": async (body, { request, administrator }) => {
    const rejected = await rejectedPassword(request, administrator, body.password);
    if (rejected) return rejected;
    const result = await startLocalBackupUpload({ userId: administrator.userId, fileName: body.fileName, size: body.size });
    if (!result.ok) return uploadFailure(request, result, "Không mở được phiên tải bản sao lưu lên.");
    return NextResponse.json({ uploadId: result.uploadId, chunkBytes: result.chunkBytes });
  },
  "upload-finish": async (body, { request, administrator }) => {
    const result = await finishLocalBackupUpload(body.uploadId, administrator.userId);
    if (!result.ok) return uploadFailure(request, result, "Không hoàn tất được việc tải bản sao lưu lên.");
    return NextResponse.json({ stamp: result.stamp, bytes: result.bytes, kind: result.kind });
  },
  "upload-cancel": async (body, { administrator }) => {
    await cancelBackupUpload(body.uploadId, administrator.userId);
    return NextResponse.json({ cancelled: true });
  },
  restore: async (body, { request, administrator }) => {
    const rejected = await rejectedPassword(request, administrator, body.password);
    if (rejected) return rejected;
    const result = await restoreLocalBackup(body.stamp, administrator.userId);
    return result.ok ? NextResponse.json(result) : fail("RESTORE_FAILED", result.message, 500);
  },
  delete: async (body, { administrator }) => {
    const result = await deleteLocalBackup(body.stamp, administrator.userId);
    return result.ok ? NextResponse.json({ deleted: body.stamp }) : fail(result.refused ? "DELETE_REFUSED" : "DELETE_FAILED", result.message, result.refused ? 409 : 500);
  },
  "clear-history": async (_body, { request, administrator }) => {
    try {
      return NextResponse.json({ cleared: await clearBackupHistory(administrator.userId) });
    } catch (error) {
      logger.error("Không xóa được lịch sử sao lưu.", { request, error });
      return fail("INTERNAL_ERROR", "Không xóa được lịch sử sao lưu. Vui lòng thử lại.", 500);
    }
  },
  "set-keep": async (body, { request, administrator }) => {
    try {
      return NextResponse.json(await updateBackupKeep(body.keep, administrator.userId, body.expectedVersion));
    } catch (error) {
      if (error instanceof ContentVersionConflictError) return fail("VERSION_CONFLICT", error.message, 409);
      logger.error("Không lưu được số bản sao lưu giữ lại.", { request, error });
      return fail("INTERNAL_ERROR", "Không lưu được số bản giữ lại. Vui lòng thử lại.", 500);
    }
  },
  "schedule-on": async () => {
    const result = await scheduleNightlyBackup();
    return result.ok ? NextResponse.json({ scheduled: true }) : fail("SCHEDULE_FAILED", result.message, 500);
  },
  "schedule-off": async () => {
    const result = await unscheduleNightlyBackup();
    return result.ok ? NextResponse.json({ scheduled: false }) : fail("SCHEDULE_FAILED", result.message, 500);
  },
};

// Chỉ Super Admin gọi được (admin-permission.ts: POST /api/v1/admin/backup không map permission nào).
// "run"/"restore" chỉ chạy một cú bấm khi local-ops.ts nhận ra môi trường (database ở localhost hoặc Backend trong Docker đã cấu hình).
async function handlePOST(request: Request) {
  const administrator = await getRequestAdministrator();
  if (!administrator) return fail("UNAUTHORIZED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", 401);
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    // Thiếu mật khẩu là lỗi người dùng nhìn thấy được: nói rõ thay vì "Yêu cầu không hợp lệ".
    const missingPassword = parsed.error.issues.some((issue) => issue.path[0] === "password");
    return fail("INVALID_INPUT", missingPassword ? "Hãy nhập mật khẩu của bạn để xác nhận." : "Yêu cầu không hợp lệ.", 400);
  }
  const body = parsed.data;
  const handle = backupActions[body.action] as (body: BackupBody, context: ActionContext) => Promise<NextResponse>;
  return handle(body, { request, administrator });
}

export const GET = withRequestContext(handleGET);
export const POST = withRequestContext(handlePOST);
