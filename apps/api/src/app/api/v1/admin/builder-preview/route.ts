import { getEquipmentById } from "@iorder/shared/server/equipment/equipment.service";
import { NextResponse } from "next/server";
import { getRequestAdministrator } from "@iorder/shared/server/auth/request-administrator";
import { hasAnyCmsPermission, hasCmsPermission } from "@iorder/shared/server/auth/permissions";
import { getAdminPageById } from "@iorder/shared/server/pages/pages.service";
import { getAdminOfferingById } from "@iorder/shared/server/offerings/offerings.service";
import { getAdminPostById } from "@iorder/shared/server/posts/posts.service";
import { getFixedWebsitePage, pagePermissionCodes } from "@iorder/shared/server/pages/pages.contract";
import { builderPreviewRequestSchema } from "@iorder/shared/server/publishing/builder-preview.contract";
import { saveBuilderPreview } from "@iorder/shared/server/publishing/builder-preview.service";
import { logger } from "@iorder/shared/server/shared/logger";
import { withRequestContext } from "@/lib/request-context";

const fail = (code: string, message: string, status: number) => NextResponse.json({ error: { code, message } }, { status });
type PreviewRequest = ReturnType<typeof builderPreviewRequestSchema.parse>;
type PreviewIssue = NonNullable<ReturnType<typeof builderPreviewRequestSchema.safeParse>["error"]>["issues"][number];
type Actor = NonNullable<Awaited<ReturnType<typeof getRequestAdministrator>>>;
type Denial = ReturnType<typeof fail> | undefined;
type PageValues = Extract<PreviewRequest["document"], { kind: "page" }>["values"];

// Nêu trường đầu tiên bị từ chối để người vận hành biết cần hoàn thiện ở đâu (đường dẫn kỹ thuật, không lộ dữ liệu).
function issueLocation(issue: PreviewIssue | undefined) {
  if (!issue?.path.length) return "";
  const unknown = issue.code === "unrecognized_keys" ? `, khóa lạ: ${issue.keys.slice(0, 5).join(", ")}` : "";
  return ` (trường: ${issue.path.slice(0, 8).join(" › ")}${unknown})`;
}

async function readPreviewRequest(request: Request): Promise<{ data: PreviewRequest } | { response: ReturnType<typeof fail> }> {
  const body = await request.text();
  if (Buffer.byteLength(body) > 2 * 1024 * 1024) return { response: fail("PAYLOAD_TOO_LARGE", "Nội dung xem trước vượt quá 2 MB.", 413) };
  let input: unknown;
  try { input = JSON.parse(body); } catch { return { response: fail("INVALID_INPUT", "Nội dung xem trước không hợp lệ.", 400) }; }
  const parsed = builderPreviewRequestSchema.safeParse(input);
  if (!parsed.success) return { response: fail("INVALID_INPUT", `Hoàn thiện thông tin được yêu cầu trước khi xem trước${issueLocation(parsed.error.issues[0])}.`, 400) };
  return { data: parsed.data };
}

// Trang hệ thống giữ nguyên đường dẫn và khuôn: bản xem trước không được gán hay gỡ ràng buộc đó.
function changesFixedBinding(existing: { slug: string } | undefined, values: PageValues) {
  const targetFixed = getFixedWebsitePage(values.slug);
  if (targetFixed && existing?.slug !== targetFixed.slug) return true;
  const fixed = getFixedWebsitePage(existing?.slug ?? values.slug);
  return Boolean(fixed && (!existing || fixed.slug !== values.slug || fixed.template !== values.template));
}

async function pageDenial(actor: Actor, documentId: string | null, values: PageValues): Promise<Denial> {
  const existing = documentId ? await getAdminPageById(documentId) : undefined;
  if (documentId && !existing) return fail("NOT_FOUND", "Không tìm thấy trang.", 404);
  if (!hasAnyCmsPermission(actor, existing ? pagePermissionCodes(existing.slug, "view") : ["pages.create"])) return fail("FORBIDDEN", "Bạn không có quyền xem trước trang này.", 403);
  if (changesFixedBinding(existing, values)) return fail("INVALID_INPUT", "Không thể đổi ràng buộc trang hệ thống trong bản xem trước.", 400);
}

const contentChecks = {
  post: { load: getAdminPostById, view: "posts.view", create: "posts.create", notFound: "Không tìm thấy bài viết.", forbidden: "Bạn không có quyền xem trước bài viết này." },
  equipment: { load: getEquipmentById, view: "equipment.view", create: "equipment.create", notFound: "Không tìm thấy thiết bị.", forbidden: "Bạn không có quyền xem trước thiết bị này." },
  offering: { load: getAdminOfferingById, view: "offerings.view", create: "offerings.create", notFound: "Không tìm thấy nội dung catalog.", forbidden: "Bạn không có quyền xem trước nội dung này." },
} as const satisfies Record<Exclude<PreviewRequest["document"]["kind"], "page">, { load: (id: string) => Promise<unknown>; view: Parameters<typeof hasCmsPermission>[1]; create: Parameters<typeof hasCmsPermission>[1]; notFound: string; forbidden: string }>;

async function documentDenial(actor: Actor, data: PreviewRequest): Promise<Denial> {
  if (data.document.kind === "page") return pageDenial(actor, data.documentId, data.document.values);
  const check = contentChecks[data.document.kind];
  const existing = data.documentId ? await check.load(data.documentId) : undefined;
  if (data.documentId && !existing) return fail("NOT_FOUND", check.notFound, 404);
  if (!hasCmsPermission(actor, existing ? check.view : check.create)) return fail("FORBIDDEN", check.forbidden, 403);
}

async function handlePOST(request: Request) {
  const actor = await getRequestAdministrator();
  if (!actor) return fail("UNAUTHORIZED", "Vui lòng đăng nhập lại.", 401);
  const read = await readPreviewRequest(request);
  if ("response" in read) return read.response;
  const data = read.data;
  if (request.headers.get("origin") !== data.parentOrigin) return fail("FORBIDDEN", "Nguồn xem trước không khớp CMS.", 403);
  try {
    const denial = await documentDenial(actor, data);
    if (denial) return denial;
    const preview = await saveBuilderPreview(actor.userId, data);
    return preview ? NextResponse.json(preview, { headers: { "cache-control": "private, no-store" } }) : fail("STALE_PREVIEW", "Bản xem trước đã có thay đổi mới hơn. Hãy thử lại.", 409);
  } catch (error) {
    logger.error("Cập nhật bản xem trước thất bại.", { request, error });
    return fail("INTERNAL_ERROR", "Không cập nhật được bản xem trước. Vui lòng thử lại.", 500);
  }
}
export const POST = withRequestContext(handlePOST);
