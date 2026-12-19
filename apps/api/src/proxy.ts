import { NextResponse, type NextRequest } from "next/server";

import { administratorSessionCookieName, getCurrentAdministrator } from "@iorder/shared/server/auth/auth.service";
import { getOriginalRequestHost, isMediaUploadOriginAllowed } from "@iorder/shared/server/media/media-origin";
import { serverOriginSecretHeader, verifyServerOriginSecret } from "@iorder/shared/server/publishing/cache-invalidation";
import { logger, requestIdHeader, resolveRequestId } from "@iorder/shared/server/shared/logger";
import { rateLimitMessage } from "@iorder/shared/server/shared/rate-limit";

import { getClientAddress, isInternalAddress } from "./lib/client-address";
import { apiRateLimiter, isRateLimitDisabled, rateLimitFor } from "./lib/rate-limit-policy";

import { actorMayAccess, adminMutationMethods as mutationMethods, requiredAdminPermissions } from "./lib/admin-permission";

type LoggedRequest = { headers: Headers; method: string; url: string };

// Chặn request dồn dập theo IP trước khi chạm DB/S3 (kiểm phiên bên dưới cũng là một truy vấn DB cho mỗi request).
// Lời gọi nội bộ (website và CMS gọi Backend từ phía server) không bị giới hạn: Next tự gán X-Forwarded-For bằng địa chỉ socket (IP container)
// nên chúng không "thiếu IP" mà trông như một khách duy nhất; chỉ đếm IP công cộng do Caddy ghi.
function rateLimitResponse(request: NextRequest, receivedOriginSecret: string | null, logged: LoggedRequest): NextResponse | null {
  const clientIp = getClientAddress(request.headers.get("x-forwarded-for"), request.headers.get("x-real-ip"));
  const trustedPublicRead = (request.method === "GET" || request.method === "HEAD")
    && request.nextUrl.pathname.startsWith("/api/v1/public/")
    && verifyServerOriginSecret(process.env.PUBLISH_WEB_REVALIDATE_SECRET, receivedOriginSecret);
  const limit = clientIp && !isInternalAddress(clientIp) && !trustedPublicRead && !isRateLimitDisabled()
    ? rateLimitFor(request.nextUrl.pathname, request.method)
    : null;
  if (clientIp && limit) {
    const decision = apiRateLimiter.consume(`${limit.group}:${clientIp}`, limit);
    if (!decision.allowed) {
      // Chỉ ghi lần đầu của mỗi cửa sổ để bị tấn công không làm ngập log.
      if (decision.firstRejection) logger.warn("Từ chối request vì vượt hạn mức.", { request: logged, group: limit.group, limit: limit.limit, ip: clientIp });
      const retryAfter = String(decision.retryAfterSeconds);
      // Form đăng nhập của trình duyệt (không phải fetch) cần quay về trang đăng nhập thay vì hiện JSON thô.
      if (limit.group === "login" && request.headers.get("content-type")?.includes("application/x-www-form-urlencoded")) {
        return new NextResponse(null, { status: 303, headers: { Location: "/admin/login?error=RATE_LIMITED", "Retry-After": retryAfter } });
      }
      return NextResponse.json(
        { error: { code: "RATE_LIMITED", message: rateLimitMessage(decision.retryAfterSeconds) } },
        { status: 429, headers: { "Retry-After": retryAfter } },
      );
    }
  }
  return null;
}

// Mutation khác nguồn, phiên đăng nhập và quyền CMS cho /api/v1/admin (null: cho đi tiếp).
async function adminAccessResponse(request: NextRequest, logged: LoggedRequest): Promise<NextResponse | null> {
  if (
    mutationMethods.has(request.method)
    && !isMediaUploadOriginAllowed(request.headers.get("origin"), getOriginalRequestHost(request.headers) ?? request.nextUrl.host)
  ) {
    logger.warn("Từ chối mutation khác nguồn.", { request: logged, origin: request.headers.get("origin") });
    return NextResponse.json(
      { error: { code: "FORBIDDEN", message: "Nguồn gửi yêu cầu không hợp lệ." } },
      { status: 403 },
    );
  }

  const required = requiredAdminPermissions(request.nextUrl.pathname, request.method);
  if (!required) return null;

  let actor: Awaited<ReturnType<typeof getCurrentAdministrator>>;
  try {
    actor = await getCurrentAdministrator(request.cookies.get(administratorSessionCookieName)?.value);
  } catch (error) {
    logger.error("Không kiểm tra được phiên đăng nhập CMS.", { request: logged, error });
    return NextResponse.json(
      { error: { code: "SERVICE_UNAVAILABLE", message: "Hệ thống tạm thời không phản hồi. Vui lòng thử lại sau ít phút." } },
      { status: 503 },
    );
  }
  if (!actor) {
    return NextResponse.json(
      { error: { code: "UNAUTHORIZED", message: "Vui lòng đăng nhập lại." } },
      { status: 401 },
    );
  }

  if (!actorMayAccess(actor, required)) {
    logger.warn("Từ chối truy cập do thiếu quyền.", { request: logged, userId: actor.userId, username: actor.username, required });
    return NextResponse.json(
      { error: { code: "FORBIDDEN", message: "Bạn không có quyền thực hiện thao tác này." } },
      { status: 403 },
    );
  }
  return null;
}

// All CMS mutations are cookie-authenticated. Reject an explicitly cross-site
// browser request before it reaches a route handler. Requests without Origin
// keep the existing compatibility contract; SameSite cookies remain the
// fallback for those legacy/non-browser clients.
export async function proxy(request: NextRequest) {
  // Mọi request mang một mã định danh (nhận từ Caddy/CMS hoặc tạo mới) để nối log giữa các app.
  const requestId = resolveRequestId(request.headers);
  const forwarded = new Headers(request.headers);
  const receivedOriginSecret = forwarded.get(serverOriginSecretHeader);
  forwarded.delete(serverOriginSecretHeader);
  forwarded.set(requestIdHeader, requestId);
  const tagged = (response: NextResponse) => { response.headers.set(requestIdHeader, requestId); return response; };
  const pass = () => tagged(NextResponse.next({ request: { headers: forwarded } }));
  const logged = { headers: forwarded, method: request.method, url: request.url };

  const limited = rateLimitResponse(request, receivedOriginSecret, logged);
  if (limited) return tagged(limited);

  if (!request.nextUrl.pathname.startsWith("/api/v1/admin")) return pass();

  const denied = await adminAccessResponse(request, logged);
  if (denied) return tagged(denied);

  return pass();
}

export const config = {
  // Toàn bộ API và media nhận request id; kiểm tra quyền chỉ áp dụng cho /api/v1/admin.
  matcher: ["/api/:path*", "/media/:path*"],
};
