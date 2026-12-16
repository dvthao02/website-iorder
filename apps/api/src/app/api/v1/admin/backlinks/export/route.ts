import { NextResponse } from "next/server";

import { getRequestAdministrator } from "@iorder/shared/server/auth/request-administrator";
import { backlinkRelLabels, backlinkStatusLabels } from "@iorder/shared/server/backlinks/backlinks.contract";
import { listBacklinks } from "@iorder/shared/server/backlinks/backlinks.service";
import { buildCsv } from "@iorder/shared/server/data-transfer/tabular";
import { logger } from "@iorder/shared/server/shared/logger";
import { withRequestContext } from "@/lib/request-context";

export const runtime = "nodejs";

// Xuất cả sổ backlink thành CSV (mở bằng Excel). Cột trùng tên cột nhập, nên file xuất sửa xong nhập lại được.
async function handleGET(request: Request) {
  if (!await getRequestAdministrator()) return NextResponse.json({ error: { code: "UNAUTHORIZED", message: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." } }, { status: 401 });
  try {
    const items = await listBacklinks();
    const csv = buildCsv(["Trang nguồn", "Trang đích", "Anchor", "Rel", "Trạng thái", "Ngày kiểm tra", "Ghi chú"],
      items.map(item => [item.sourceUrl, item.targetUrl, item.anchorText, backlinkRelLabels[item.rel], backlinkStatusLabels[item.status], item.checkedOn, item.note]));
    const date = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" });
    return new NextResponse(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="backlink-${date}.csv"`, "x-export-count": String(items.length), "cache-control": "no-store" } });
  } catch (error) {
    logger.error("Không xuất được danh sách backlink.", { request, error });
    return NextResponse.json({ error: { code: "INTERNAL_ERROR", message: "Không xuất được file lúc này." } }, { status: 500 });
  }
}

export const GET = withRequestContext(handleGET);
