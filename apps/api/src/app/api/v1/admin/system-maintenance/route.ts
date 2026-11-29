import { NextResponse } from "next/server";

import { getRequestAdministrator } from "@iorder/shared/server/auth/request-administrator";
import { isSuperAdmin } from "@iorder/shared/server/auth/permissions";
import { logger } from "@iorder/shared/server/shared/logger";
import { maintenance, maintenanceRequestSchema, MaintenanceBusyError } from "@iorder/shared/server/system/maintenance";
import { forbiddenResponse } from "@/lib/admin-access";
import { withRequestContext } from "@/lib/request-context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const fail = (code: string, message: string, status: number) => NextResponse.json({ error: { code, message } }, { status });

// Dọn thùng rác từ CMS (Tình trạng hệ thống › Tác vụ định kỳ). Body { task, apply }: apply=false chỉ đếm để người vận hành xem trước,
// apply=true xóa vĩnh viễn. Chỉ Super Admin: module system chỉ có quyền xem nên proxy đã chặn người khác (xem admin-permission.ts),
// kiểm lại ở đây vì đây là thao tác xóa không hoàn tác được.
async function handlePOST(request: Request) {
  const actor = await getRequestAdministrator();
  if (!actor) return fail("UNAUTHORIZED", "Vui lòng đăng nhập lại.", 401);
  if (!isSuperAdmin(actor)) return forbiddenResponse("Chỉ Super Admin được dọn dữ liệu.");
  const body = maintenanceRequestSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail("INVALID_INPUT", "Yêu cầu dọn dữ liệu không hợp lệ.", 400);
  try {
    const result = body.data.apply ? await maintenance.run(body.data.task, actor.userId) : await maintenance.preview(body.data.task);
    return NextResponse.json({ result }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    if (error instanceof MaintenanceBusyError) return fail("BUSY", "Đang có một lần dọn cùng loại chạy. Đợi nó xong rồi thử lại.", 409);
    logger.error("Không dọn được dữ liệu từ CMS.", { request, error, task: body.data.task, apply: body.data.apply });
    return fail("INTERNAL_ERROR", "Không dọn được dữ liệu. Vui lòng thử lại; chi tiết có ở Nhật ký lỗi.", 500);
  }
}

export const POST = withRequestContext(handlePOST);
