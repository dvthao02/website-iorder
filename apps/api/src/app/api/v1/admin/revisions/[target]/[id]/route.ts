import { NextResponse } from "next/server";
import { revalidatePath } from "@/lib/publish-cache-revalidation";
import { z } from "zod";
import { getRequestAdministrator } from "@iorder/shared/server/auth/request-administrator";
import { revisionTargetSchema, restoreRevisionSchema } from "@iorder/shared/server/revisions/revisions.contract";
import { getRevisionHistory, getRevisionTargetState, restoreRevision } from "@iorder/shared/server/revisions/revisions.service";
import { pagePermissionCodes } from "@iorder/shared/server/pages/pages.contract";
import { EquipmentVersionConflictError } from "@iorder/shared/server/equipment/equipment-version";
import { PageVersionConflictError } from "@iorder/shared/server/pages/page-version";
import { ContentVersionConflictError } from "@iorder/shared/server/shared/content-version";
import { NavigationVersionConflictError } from "@iorder/shared/server/navigation/navigation.service";
import { SupportDownloadVersionConflictError } from "@iorder/shared/server/support/support-downloads.service";
import { denyPublishUnless, denyUnless } from "@/lib/admin-access";
import { revisionTargetModules } from "@/lib/admin-permission";
import type { CmsPermissionCode } from "@iorder/shared/server/auth/permissions";
import { withRequestContext } from "@/lib/request-context";

type Context = { params: Promise<{ target: string; id: string }> };
type Administrator = NonNullable<Awaited<ReturnType<typeof getRequestAdministrator>>>;
type RevisionTarget = z.infer<typeof revisionTargetSchema>;
const fail = (code: string, message: string, status: number) => NextResponse.json({ error: { code, message } }, { status });

async function viewHistory(user: Administrator, target: RevisionTarget, id: string) {
  // Proxy chỉ kiểm tra quyền chung của nhóm trang; xem lịch sử phải đúng quyền theo slug của trang.
  if (target === "pages") {
    const pageState = await getRevisionTargetState(target, id);
    const deniedView = pageState ? denyUnless(user, pagePermissionCodes(pageState.slug, "view"), "Bạn không có quyền xem lịch sử của trang này.") : null;
    if (deniedView) return deniedView;
  }
  return NextResponse.json({ revisions: await getRevisionHistory(target, id) });
}

// Nội dung có kiểm phiên bản: khôi phục phải gửi expectedVersion (tải lại màn sửa nếu thiếu).
const reloadMessages: Partial<Record<RevisionTarget, string>> = {
  equipment: "Vui lòng tải lại thiết bị trước khi khôi phục phiên bản.",
  pages: "Vui lòng tải lại trang trước khi khôi phục phiên bản.",
  posts: "Vui lòng tải lại nội dung trước khi khôi phục phiên bản.",
  offerings: "Vui lòng tải lại nội dung trước khi khôi phục phiên bản.",
};

// Khôi phục giữ trạng thái hiện tại: bản nháp chỉ cần quyền sửa, nội dung đang/sắp hiện trên website cần quyền xuất bản.
// Menu cần navigation.update; tệp tải về vẫn cần publish (bật/tắt hiển thị nằm trong dữ liệu khôi phục).
async function restoreDenial(user: Administrator, target: RevisionTarget, id: string) {
  const targetModule = revisionTargetModules[target];
  const state = await getRevisionTargetState(target, id);
  const updatePermission = target === "pages" ? pagePermissionCodes(state?.slug, "update") : `${targetModule}.update` as CmsPermissionCode;
  const publishPermission = target === "pages" ? pagePermissionCodes(state?.slug, "publish") : `${targetModule}.publish` as CmsPermissionCode;
  const message = "Bạn không có quyền khôi phục phiên bản của nội dung này.";
  if (targetModule === "navigation") return denyUnless(user, "navigation.update", message);
  if (!state) return denyUnless(user, publishPermission, message);
  return denyUnless(user, updatePermission, message) ?? denyPublishUnless(user, publishPermission, { currentStatus: state.status });
}

async function restoreTarget(request: Request, user: Administrator, target: RevisionTarget, id: string) {
  const body = restoreRevisionSchema.parse(await request.json());
  const reload = reloadMessages[target];
  if (reload && body.expectedVersion === undefined) return fail("INVALID_INPUT", reload, 400);
  const denied = await restoreDenial(user, target, id);
  if (denied) return denied;
  const result = await restoreRevision(target, id, body.revisionId, user.userId, body.expectedVersion);
  if (!result) return fail("NOT_FOUND", "Không tìm thấy nội dung hoặc phiên bản cần khôi phục.", 404);
  revalidatePath("/", "layout");
  return NextResponse.json({ restored: true });
}

const versionConflicts = [NavigationVersionConflictError, SupportDownloadVersionConflictError, ContentVersionConflictError, PageVersionConflictError, EquipmentVersionConflictError];

function failure(error: unknown) {
  if (versionConflicts.some((Conflict) => error instanceof Conflict)) return fail("VERSION_CONFLICT", (error as Error).message, 409);
  if (error instanceof z.ZodError || error instanceof SyntaxError) return fail("INVALID_INPUT", "Phiên bản không phù hợp với cấu trúc hiện tại. Vui lòng kiểm tra nội dung và ảnh liên kết.", 400);
  return fail("INTERNAL_ERROR", "Không thể xử lý lịch sử nội dung lúc này.", 500);
}

async function handle(request: Request, context: Context, restore: boolean) {
  const user = await getRequestAdministrator();
  if (!user) return fail("UNAUTHORIZED", "Vui lòng đăng nhập lại.", 401);
  const params = await context.params;
  const parsed = z.object({ target: revisionTargetSchema, id: z.string().uuid() }).safeParse(params);
  if (!parsed.success) return fail("INVALID_INPUT", "Nội dung cần xem lịch sử không hợp lệ.", 400);
  const { target, id } = parsed.data;
  try {
    return restore ? await restoreTarget(request, user, target, id) : await viewHistory(user, target, id);
  } catch (error) {
    return failure(error);
  }
}

const handleGET = async (request: Request, context: Context) => handle(request, context, false);
const handlePOST = async (request: Request, context: Context) => handle(request, context, true);

export const GET = withRequestContext(handleGET);
export const POST = withRequestContext(handlePOST);
