import { NextResponse } from "next/server";
import { z } from "zod";

import { AccountUnavailableError } from "@iorder/shared/server/auth/account.contract";
import { getOwnSidebarPreferences, updateOwnSidebarPreferences } from "@iorder/shared/server/auth/account.service";
import { getRequestAdministrator } from "@iorder/shared/server/auth/request-administrator";
import { logger } from "@iorder/shared/server/shared/logger";
import { withRequestContext } from "@/lib/request-context";

export const runtime = "nodejs";

const fail = (code: string, message: string, status: number) => NextResponse.json({ error: { code, message } }, { status });

// Tùy chỉnh thanh bên CMS của chính tài khoản đang đăng nhập (ẩn, ghim, thứ tự): ai cũng tự chỉnh của mình, không cần quyền riêng.
async function handleGET(request: Request) {
  const actor = await getRequestAdministrator();
  if (!actor) return fail("UNAUTHORIZED", "Vui lòng đăng nhập lại.", 401);
  try {
    return NextResponse.json({ sidebar: await getOwnSidebarPreferences(actor) });
  } catch (error: unknown) {
    if (error instanceof AccountUnavailableError) return fail("UNAUTHORIZED", "Vui lòng đăng nhập lại.", 401);
    logger.error("Đọc tùy chỉnh thanh bên thất bại.", { request, error });
    return fail("INTERNAL_ERROR", "Không đọc được tùy chỉnh thanh bên.", 500);
  }
}

async function handlePUT(request: Request) {
  const actor = await getRequestAdministrator();
  if (!actor) return fail("UNAUTHORIZED", "Vui lòng đăng nhập lại.", 401);
  let input: unknown;
  try { input = await request.json(); } catch { return fail("INVALID_INPUT", "Dữ liệu gửi lên không hợp lệ.", 400); }
  try {
    return NextResponse.json({ sidebar: await updateOwnSidebarPreferences(actor, (input as { sidebar?: unknown } | null)?.sidebar) });
  } catch (error: unknown) {
    if (error instanceof z.ZodError) return fail("INVALID_INPUT", "Tùy chỉnh thanh bên không hợp lệ.", 400);
    if (error instanceof AccountUnavailableError) return fail("UNAUTHORIZED", "Vui lòng đăng nhập lại.", 401);
    logger.error("Lưu tùy chỉnh thanh bên thất bại.", { request, error });
    return fail("INTERNAL_ERROR", "Không lưu được tùy chỉnh thanh bên. Vui lòng thử lại.", 500);
  }
}

export const GET = withRequestContext(handleGET);
export const PUT = withRequestContext(handlePUT);
