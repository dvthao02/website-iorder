import { branchSiteIdPattern } from "@iorder/shared/server/shared/branch-site-paths";
import { NextResponse } from "next/server";
import { revalidatePath } from "@/lib/publish-cache-revalidation";
import { z } from "zod";
import { getRequestAdministrator } from "@iorder/shared/server/auth/request-administrator";
import { getEquipmentGroups, getEquipmentPage, writeEquipment } from "@iorder/shared/server/equipment/equipment.service";
import { adminListQuerySchema, listSortParams } from "@iorder/shared/server/shared/admin-list.contract";
import { equipmentWriteRequestSchema } from "@iorder/shared/server/equipment/equipment.contract";
import { EquipmentVersionConflictError } from "@iorder/shared/server/equipment/equipment-version";
import { ContentVersionConflictError } from "@iorder/shared/server/shared/content-version";
import { hasDatabaseErrorCode } from "@iorder/shared/server/shared/database-error";
import { denyPublishUnless, denyUnless, forbiddenResponse, requestedStatusOf } from "@/lib/admin-access";
import { getEquipmentById, getEquipmentGroupVisibility } from "@iorder/shared/server/equipment/equipment.service";
import { hasCmsPermission } from "@iorder/shared/server/auth/permissions";
import { logger } from "@iorder/shared/server/shared/logger";
import { withRequestContext } from "@/lib/request-context";

function requestedGroupVisibility(values: unknown) {
  return values && typeof values === "object" && "isEnabled" in values && values.isEnabled === true ? "published" : "draft";
}

async function handleGET(request: Request) {
  const user = await getRequestAdministrator();
  if (!user) return NextResponse.json({ error: { code: "UNAUTHORIZED", message: "Vui lòng đăng nhập lại." } }, { status: 401 });
  try {
    const query = new URL(request.url).searchParams;
    if (query.get("groupsOnly") === "1") return NextResponse.json({ equipmentGroups: await getEquipmentGroups() });
    const pagination = adminListQuerySchema.safeParse({ page: query.get("page") ?? undefined, pageSize: query.get("pageSize") ?? undefined, query: query.get("query") ?? undefined, ...listSortParams(query) });
    const status = z.enum(["draft", "review", "scheduled", "published", "archived"]).optional().safeParse(query.get("status") || undefined);
    const groupId = z.string().uuid().optional().safeParse(query.get("groupId") || undefined);
    const site = z.union([z.literal("main"), z.string().regex(branchSiteIdPattern)]).optional().safeParse(query.get("site") || undefined);
    if (!pagination.success || !status.success || !groupId.success || !site.success) return NextResponse.json({ error: { code: "INVALID_INPUT", message: "Bộ lọc danh sách thiết bị không hợp lệ." } }, { status: 400 });
    const [result, equipmentGroups] = await Promise.all([getEquipmentPage({ ...pagination.data, status: status.data, groupId: groupId.data, site: site.data }), getEquipmentGroups()]);
    return NextResponse.json({ result, equipmentGroups });
  } catch (error) {
    logger.error("Tải danh sách thiết bị hoặc nhóm trong CMS thất bại.", { request, error });
    return NextResponse.json({ error: { code: "INTERNAL_ERROR", message: "Không thể tải danh sách thiết bị hoặc nhóm lúc này. Vui lòng thử lại." } }, { status: 500 });
  }
}

type Administrator = NonNullable<Awaited<ReturnType<typeof getRequestAdministrator>>>;
type EquipmentWriteRequest = ReturnType<typeof equipmentWriteRequestSchema.parse>;

const fail = (code: string, message: string, status: number) => NextResponse.json({ error: { code, message } }, { status });

// An enabled group exposes all of its equipment, so groups follow the same
// publish rule as items: showing a group or editing a visible one needs publish.
async function equipmentWriteDenial(user: Administrator, body: EquipmentWriteRequest) {
  const denied = denyUnless(user, body.id ? "equipment.update" : "equipment.create");
  if (denied) return denied;
  if (body.kind === "items") return denyPublishUnless(user, "equipment.publish", { requestedStatus: requestedStatusOf(body.values), currentStatus: body.id ? (await getEquipmentById(body.id))?.status : null });
  return denyPublishUnless(user, "equipment.publish", { requestedStatus: requestedGroupVisibility(body.values), currentStatus: body.id && await getEquipmentGroupVisibility(body.id) ? "published" : null });
}

function equipmentWriteFailure(error: unknown) {
  if (error instanceof EquipmentVersionConflictError || error instanceof ContentVersionConflictError) return fail("VERSION_CONFLICT", error.message, 409);
  if (error instanceof z.ZodError || error instanceof SyntaxError) return fail("INVALID_INPUT", "Kiểm tra nhóm, tên, slug, giá, ảnh và cấu trúc thông số trước khi lưu.", 400);
  if (hasDatabaseErrorCode(error, "23505")) return fail("DUPLICATE_SLUG", "Slug đã được sử dụng. Vui lòng chọn slug khác.", 409);
  return fail("INTERNAL_ERROR", "Không thể lưu thiết bị hoặc nhóm lúc này.", 500);
}

async function handlePOST(request: Request) {
  const user = await getRequestAdministrator();
  if (!user) return fail("UNAUTHORIZED", "Vui lòng đăng nhập lại.", 401);
  try {
    const body = equipmentWriteRequestSchema.parse(await request.json());
    const denied = await equipmentWriteDenial(user, body);
    if (denied) return denied;
    const onlyIfHidden = body.kind === "groups" && !hasCmsPermission(user, "equipment.publish");
    const id = await writeEquipment(body.kind, body.id, body.values, user.userId, undefined, body.expectedVersion, { onlyIfHidden });
    if (!id && body.id && onlyIfHidden) return forbiddenResponse("Bạn không có quyền sửa nhóm thiết bị đang hiển thị trên website.");
    if (!id) return fail("NOT_FOUND", "Không tìm thấy thiết bị hoặc nhóm.", 404);
    revalidatePath("/equipment", "layout");
    return NextResponse.json({ id, ...(body.kind === "items" ? { version: body.id ? body.expectedVersion! + 1 : 1 } : {}) });
  } catch (error) {
    return equipmentWriteFailure(error);
  }
}

export const GET = withRequestContext(handleGET);
export const POST = withRequestContext(handlePOST);
