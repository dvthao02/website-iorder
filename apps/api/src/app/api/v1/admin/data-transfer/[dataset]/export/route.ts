import { NextResponse } from "next/server";

import { handleExportRequest } from "@/lib/data-transfer-export";
import { withRequestContext } from "@/lib/request-context";
import { transferDatasetSchema } from "@iorder/shared/server/data-transfer/data-transfer.contract";

export const runtime = "nodejs";

type RouteProps = { params: Promise<{ dataset: string }> };

// Xuất các mục đã chọn, đang lọc hoặc tất cả. Dùng POST để gửi danh sách mục dài; chỉ cần quyền xem (xem admin-permission.ts).
async function handlePOST(request: Request, { params }: RouteProps) {
  const dataset = transferDatasetSchema.safeParse((await params).dataset);
  if (!dataset.success) return NextResponse.json({ error: { code: "NOT_FOUND", message: "Không có bảng dữ liệu này." } }, { status: 404 });
  return handleExportRequest(request, dataset.data);
}

export const POST = withRequestContext(handlePOST);
