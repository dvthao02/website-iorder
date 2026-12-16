import { NextResponse } from "next/server";

import { getRequestAdministrator } from "@iorder/shared/server/auth/request-administrator";
import { applyBacklinkImport, previewBacklinkImport } from "@iorder/shared/server/backlinks/backlinks.service";
import { maxImportBytes, TabularFileError } from "@iorder/shared/server/data-transfer/tabular";
import { logger } from "@iorder/shared/server/shared/logger";
import { withRequestContext } from "@/lib/request-context";

export const runtime = "nodejs";

const fail = (code: string, message: string, status: number) => NextResponse.json({ error: { code, message } }, { status });
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" });

// Nhập backlink từ file .csv/.xlsx xuất ở công cụ thật. mode=preview chỉ đếm (không ghi); mode=apply ghi trong một transaction. Quyền: settings.update.
async function handlePOST(request: Request) {
  const administrator = await getRequestAdministrator();
  if (!administrator) return fail("UNAUTHORIZED", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.", 401);
  let form: FormData;
  try { form = await request.formData(); } catch { return fail("INVALID_INPUT", "Vui lòng chọn file .csv hoặc .xlsx để nhập.", 400); }
  const upload = form.get("file");
  if (!(upload instanceof File)) return fail("INVALID_INPUT", "Vui lòng chọn file .csv hoặc .xlsx để nhập.", 400);
  if (upload.size > maxImportBytes) return fail("INVALID_FILE", "File lớn hơn 2 MB; hãy chia nhỏ file.", 400);
  const file = { name: upload.name, bytes: Buffer.from(await upload.arrayBuffer()) };
  try {
    const preview = form.get("mode") === "apply" ? await applyBacklinkImport(file, today(), administrator.userId) : await previewBacklinkImport(file, today());
    if (preview.fileError) return fail("INVALID_FILE", preview.fileError, 400);
    return NextResponse.json({ preview });
  } catch (error) {
    if (error instanceof TabularFileError) return fail("INVALID_FILE", error.message, 400);
    logger.error("Không nhập được file backlink.", { request, error });
    return fail("INTERNAL_ERROR", "Không nhập được file lúc này.", 500);
  }
}

export const POST = withRequestContext(handlePOST);
