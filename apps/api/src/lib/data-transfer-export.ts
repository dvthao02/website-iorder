import { NextResponse } from "next/server";
import { z } from "zod";

import { denyUnless } from "@/lib/admin-access";
import { getRequestAdministrator } from "@iorder/shared/server/auth/request-administrator";
import type { CmsPermissionCode } from "@iorder/shared/server/auth/permissions";
import { exportRequestSchema, transferDatasetModules, type TransferDatasetId } from "@iorder/shared/server/data-transfer/data-transfer.contract";
import { exportDataset, filteredExportIds } from "@iorder/shared/server/data-transfer/data-transfer.service";
import { TabularFileError } from "@iorder/shared/server/data-transfer/tabular";
import { exportPostsWord } from "@iorder/shared/server/data-transfer/word.service";
import { logger } from "@iorder/shared/server/shared/logger";

function fail(code: string, message: string, status: number) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/** Tạo file xuất (cả bảng hoặc chỉ các mục ids); Word chỉ cho Bài viết/Hướng dẫn. */
export async function exportResponse(request: Request, dataset: TransferDatasetId, format: "xlsx" | "csv" | "word", ids?: readonly string[]) {
  try {
    if (format === "word") {
      // Bài viết/Hướng dẫn: gói .zip mỗi bài một file .docx.
      const kind = dataset === "posts" || dataset === "guides" ? dataset : null;
      if (!kind) return fail("INVALID_INPUT", "Chỉ bài viết và hướng dẫn xuất được file Word.", 400);
      const file = await exportPostsWord(kind, ids);
      if (!file.count) return fail("INVALID_FILE", ids ? "Không còn bài nào để xuất (có thể vừa bị xóa hoặc đổi). Hãy tải lại danh sách." : "Chưa có bài nào để xuất.", 400);
      return new NextResponse(new Uint8Array(file.body), { headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="${file.fileName}"`, "x-export-count": String(file.count), "cache-control": "no-store" } });
    }
    const file = await exportDataset(dataset, format, ids);
    return new NextResponse(typeof file.body === "string" ? file.body : new Uint8Array(file.body), { headers: {
      "content-type": file.contentType,
      "content-disposition": `attachment; filename="${file.fileName}"`,
      "x-export-count": String(file.rows),
      "cache-control": "no-store",
    } });
  } catch (error) {
    if (error instanceof TabularFileError) return fail("INVALID_FILE", error.message, 400);
    logger.error("Xuất dữ liệu ra file thất bại.", { request, error, dataset });
    return fail("INTERNAL_ERROR", "Không thể xuất dữ liệu lúc này. Vui lòng thử lại.", 500);
  }
}

// Xuất cả bảng (hoặc các mục đã chọn: ?ids=) ra .xlsx hoặc .csv (file này cũng là mẫu để sửa rồi nhập lại).

/** POST …/data-transfer/<bảng>/export: xuất theo phạm vi từ menu Nhập / Xuất của CMS, JSON { format, ids? | filter? } (đã chọn, đang lọc, hoặc tất cả). */
export async function handleExportRequest(request: Request, dataset: TransferDatasetId) {
  const administrator = await getRequestAdministrator();
  if (!administrator) return fail("UNAUTHORIZED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", 401);
  const denied = denyUnless(administrator, `${transferDatasetModules[dataset]}.view` as CmsPermissionCode);
  if (denied) return denied;
  let body: z.infer<typeof exportRequestSchema>;
  try { body = exportRequestSchema.parse(await request.json()); } catch { return fail("INVALID_INPUT", "Phạm vi xuất không hợp lệ. Hãy tải lại trang rồi thử lại.", 400); }
  let ids = body.ids;
  if (!ids && body.filter) {
    try { ids = await filteredExportIds(dataset, body.filter); } catch (error) {
      if (error instanceof TabularFileError) return fail("INVALID_INPUT", error.message, 400);
      logger.error("Lọc dữ liệu để xuất thất bại.", { request, error, dataset });
      return fail("INTERNAL_ERROR", "Không thể xuất dữ liệu lúc này. Vui lòng thử lại.", 500);
    }
    if (!ids.length) return fail("INVALID_INPUT", "Không có mục nào khớp bộ lọc.", 400);
  }
  return exportResponse(request, dataset, body.format, ids);
}
