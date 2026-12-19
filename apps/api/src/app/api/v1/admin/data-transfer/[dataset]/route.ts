import { NextResponse } from "next/server";
import { z } from "zod";

import { revalidatePath } from "@/lib/publish-cache-revalidation";
import { denyUnless } from "@/lib/admin-access";
import { exportResponse } from "@/lib/data-transfer-export";
import { withRequestContext } from "@/lib/request-context";
import { getRequestAdministrator } from "@iorder/shared/server/auth/request-administrator";
import type { CmsPermissionCode } from "@iorder/shared/server/auth/permissions";
import { exportIdsSchema, importExpectedSchema, importGroupsSchema, transferDatasetModules, transferDatasetSchema, transferFormatSchema, type TransferDatasetId } from "@iorder/shared/server/data-transfer/data-transfer.contract";
import { applyImportFile, previewImport } from "@iorder/shared/server/data-transfer/data-transfer.service";
import { listTableSheets, maxImportBytes, TabularFileError } from "@iorder/shared/server/data-transfer/tabular";
import { ImportBlockedError } from "@iorder/shared/server/data-transfer/transfer";
import { logger } from "@iorder/shared/server/shared/logger";

export const runtime = "nodejs";

type RouteProps = { params: Promise<{ dataset: string }> };

// Đường dẫn website cần làm mới sau khi nhập.
const publicPaths: Record<TransferDatasetId, string[]> = {
  equipment: ["/equipment"], "equipment-groups": ["/equipment"],
  "offerings-software": ["/software"], "offerings-solution": ["/solutions"],
  posts: ["/news"], guides: ["/support/guides"], categories: ["/news"], tags: ["/news"],
  // Đối tác/đánh giá hiện ở nhiều trang; chuyển hướng được website lưu cache theo từng đường dẫn: làm mới toàn bộ.
  partners: ["/"], testimonials: ["/"], redirects: ["/"],
};

function fail(code: string, message: string, status: number) {
  return NextResponse.json({ error: { code, message } }, { status });
}

async function handleGET(request: Request, { params }: RouteProps) {
  const administrator = await getRequestAdministrator();
  if (!administrator) return fail("UNAUTHORIZED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", 401);
  const dataset = transferDatasetSchema.safeParse((await params).dataset);
  const searchParams = new URL(request.url).searchParams;
  const format = transferFormatSchema.safeParse(searchParams.get("format") ?? "xlsx");
  const idsParam = searchParams.get("ids");
  const ids = idsParam === null ? undefined : exportIdsSchema.safeParse(idsParam.split(",").filter(Boolean));
  if (!dataset.success) return fail("NOT_FOUND", "Không có bảng dữ liệu này.", 404);
  if (!format.success) return fail("INVALID_INPUT", "Định dạng xuất chỉ nhận xlsx, csv hoặc word.", 400);
  if (ids && !ids.success) return fail("INVALID_INPUT", "Danh sách mục cần xuất không hợp lệ (tối đa 200 mục).", 400);
  const denied = denyUnless(administrator, `${transferDatasetModules[dataset.data]}.view` as CmsPermissionCode);
  if (denied) return denied;
  return exportResponse(request, dataset.data, format.data, ids?.data);
}

type Administrator = NonNullable<Awaited<ReturnType<typeof getRequestAdministrator>>>;
type ImportFile = { name: string; bytes: Buffer; sheetName: string | undefined };
type ImportMode = "apply" | "sheets" | "preview";

const importModeOf = (value: FormDataEntryValue | null): ImportMode => value === "apply" ? "apply" : value === "sheets" ? "sheets" : "preview";
const invalidSheet = (sheet: FormDataEntryValue | null) => sheet !== null && (typeof sheet !== "string" || !sheet || sheet.length > 31);

/** File cần nhập lấy từ form; thiếu, quá lớn hoặc sheet sai thì trả về phản hồi lỗi. */
async function readImportFile(form: FormData): Promise<{ file: ImportFile } | { response: NextResponse }> {
  const upload = form.get("file");
  if (!(upload instanceof File)) return { response: fail("INVALID_INPUT", "Vui lòng chọn file .xlsx hoặc .csv để nhập.", 400) };
  if (upload.size > maxImportBytes) return { response: fail("INVALID_FILE", "File lớn hơn 2 MB; hãy chia nhỏ file.", 400) };
  const sheet = form.get("sheet");
  if (invalidSheet(sheet)) return { response: fail("INVALID_INPUT", "Sheet được chọn không hợp lệ.", 400) };
  return { file: { name: upload.name, bytes: Buffer.from(await upload.arrayBuffer()), sheetName: typeof sheet === "string" ? sheet : undefined } };
}

async function applyImport(dataset: TransferDatasetId, file: ImportFile, form: FormData, administrator: Administrator) {
  const expected = importExpectedSchema.parse(JSON.parse(String(form.get("expected") ?? "{}")));
  const groups = importGroupsSchema.parse(JSON.parse(String(form.get("groups") ?? "[]")));
  const result = await applyImportFile(dataset, file, expected, administrator, groups);
  if (result.created || result.updated || result.createdGroups?.length) for (const path of publicPaths[dataset]) revalidatePath(path, "layout");
  return NextResponse.json({ result }, { status: result.failed ? 207 : 200 });
}

function importFailure(error: unknown, request: Request, dataset: TransferDatasetId, mode: ImportMode) {
  if (error instanceof TabularFileError) return fail("INVALID_FILE", error.message, 400);
  if (error instanceof ImportBlockedError) return fail(error.status === 409 ? "VERSION_CONFLICT" : "IMPORT_BLOCKED", error.message, error.status);
  if (error instanceof z.ZodError || error instanceof SyntaxError) return fail("INVALID_INPUT", "Dữ liệu xem trước không hợp lệ; hãy xem trước lại.", 400);
  logger.error("Nhập dữ liệu từ file thất bại.", { request, error, dataset, mode });
  return fail("INTERNAL_ERROR", "Không thể nhập dữ liệu lúc này. Vui lòng thử lại.", 500);
}

// multipart: file (.xlsx/.csv), mode = preview | apply, expected (JSON slug → phiên bản lúc xem trước, chỉ khi apply).
async function handlePOST(request: Request, { params }: RouteProps) {
  const administrator = await getRequestAdministrator();
  if (!administrator) return fail("UNAUTHORIZED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", 401);
  const dataset = transferDatasetSchema.safeParse((await params).dataset);
  if (!dataset.success) return fail("NOT_FOUND", "Không có bảng dữ liệu này.", 404);
  const owner = transferDatasetModules[dataset.data];
  // Từng dòng còn được kiểm quyền tạo/sửa/xuất bản riêng trong kế hoạch nhập.
  const denied = denyUnless(administrator, [`${owner}.create`, `${owner}.update`] as CmsPermissionCode[]);
  if (denied) return denied;

  let form: FormData;
  try { form = await request.formData(); } catch { return fail("INVALID_INPUT", "Vui lòng chọn file .xlsx hoặc .csv để nhập.", 400); }
  const mode = importModeOf(form.get("mode"));
  const read = await readImportFile(form);
  if ("response" in read) return read.response;
  const { file } = read;

  try {
    if (mode === "sheets") return NextResponse.json({ sheets: listTableSheets(file) });
    if (mode === "preview") return NextResponse.json({ plan: await previewImport(dataset.data, file, administrator) });
    return await applyImport(dataset.data, file, form, administrator);
  } catch (error) {
    return importFailure(error, request, dataset.data, mode);
  }
}

export const GET = withRequestContext(handleGET);
export const POST = withRequestContext(handlePOST);
