import { NextResponse } from "next/server";
import { z } from "zod";

import { isSuperAdmin } from "@iorder/shared/server/auth/permissions";
import { getRequestAdministrator } from "@iorder/shared/server/auth/request-administrator";
import {
  disconnectSearchConsole, finishSearchConsoleConnect, getSearchConsoleConnectStatus, InvalidPasswordError, runSearchConsoleSetup,
  SearchConsoleConnectError, SecretsError, startSearchConsoleConnect, TooManyAttemptsError,
} from "@iorder/shared/server/search-console/search-console.connect";
import { searchConsoleConnectActionSchema } from "@iorder/shared/server/search-console/search-console.connect.contract";
import { logger } from "@iorder/shared/server/shared/logger";
import { refreshPublicWebsiteNow } from "@/lib/publish-cache-revalidation";
import { withRequestContext } from "@/lib/request-context";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Các bước tự động đợi website gắn thẻ xác minh (tối đa ~20 giây) rồi gọi Google.
export const maxDuration = 60;

// Google Search Console bằng "Đăng nhập Google" (CMS › SEO › Google Search Console). Xem trạng thái: quyền xem cài đặt (admin-permission.ts).
// Thay đổi CHỈ Super Admin (POST không map quyền nào nên proxy chỉ cho Super Admin; ở đây kiểm lại). Không trả token.
//   GET  trạng thái (đã có Client ID chưa, tài khoản đã đăng nhập, các bước đã xong, việc cần làm)
//   POST { action: "connect", password, redirectUri } → { authUrl } · { action: "finish", code, state } (trang quay lại gọi)
//        { action: "setup" } (làm lại các bước) · { action: "disconnect", password }
const noStore = { "cache-control": "no-store" };
const fail = (code: string, message: string, status: number, headers: Record<string, string> = {}) => NextResponse.json({ error: { code, message } }, { status, headers: { ...noStore, ...headers } });

// Lỗi từ Google dùng 422 (không 502): Cloudflare thay trang 502 nên người vận hành không đọc được lời nhắc.
const statusByCode = { CLIENT_MISSING: 409, INVALID_REDIRECT: 400, STATE_INVALID: 400, NOT_CONNECTED: 409, GOOGLE_ERROR: 422 } as const;

function mapError(error: unknown, request: Request) {
  if (error instanceof InvalidPasswordError) return fail("INVALID_PASSWORD", error.message, 403);
  if (error instanceof TooManyAttemptsError) return fail("TOO_MANY_ATTEMPTS", error.message, 429, { "retry-after": String(Math.ceil(error.retryAfterSeconds)) });
  if (error instanceof SearchConsoleConnectError) return fail(error.code, error.message, statusByCode[error.code]);
  if (error instanceof SecretsError) return fail("SECRETS_UNAVAILABLE", error.message, 503);
  if (error instanceof z.ZodError) return fail("INVALID_INPUT", error.issues[0]?.message ?? "Yêu cầu không hợp lệ.", 400);
  if (error instanceof SyntaxError) return fail("INVALID_INPUT", "Yêu cầu không hợp lệ.", 400);
  logger.error("Search Console: lỗi không xác định khi kết nối.", { request, error });
  return fail("INTERNAL_ERROR", "Không xử lý được yêu cầu lúc này. Vui lòng thử lại.", 500);
}

const hooks = { refreshWebsite: refreshPublicWebsiteNow };

async function handleGET(request: Request) {
  const user = await getRequestAdministrator();
  if (!user) return fail("UNAUTHORIZED", "Vui lòng đăng nhập lại.", 401);
  try {
    return NextResponse.json({ status: await getSearchConsoleConnectStatus() }, { headers: noStore });
  } catch (error) {
    return mapError(error, request);
  }
}

async function handlePOST(request: Request) {
  const user = await getRequestAdministrator();
  if (!user) return fail("UNAUTHORIZED", "Vui lòng đăng nhập lại.", 401);
  if (!isSuperAdmin(user)) return fail("FORBIDDEN", "Chỉ Super Admin được kết nối Google Search Console.", 403);
  try {
    const body = searchConsoleConnectActionSchema.parse(await request.json());
    const userId = user.userId;
    switch (body.action) {
      case "connect": return NextResponse.json(await startSearchConsoleConnect({ userId, password: body.password, redirectUri: body.redirectUri }), { headers: noStore });
      case "finish": await finishSearchConsoleConnect({ userId, code: body.code, state: body.state }, hooks); break;
      case "setup": await runSearchConsoleSetup(userId, hooks); break;
      case "disconnect": await disconnectSearchConsole({ userId, password: body.password }); break;
    }
    return NextResponse.json({ status: await getSearchConsoleConnectStatus() }, { headers: noStore });
  } catch (error) {
    return mapError(error, request);
  }
}

export const GET = withRequestContext(handleGET);
export const POST = withRequestContext(handlePOST);
