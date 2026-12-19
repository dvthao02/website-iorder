import { createRateLimiter, type RateLimitRule, type RateLimiter } from "@iorder/shared/server/shared/rate-limit";

// Hạn mức theo IP cho từng nhóm đường dẫn của Backend (cửa sổ 1 phút). Đây là van xả lũ chạy trước khi chạm DB/S3; quota đăng nhập
// và liên hệ ở PostgreSQL (login-throttle, leads.rate-limit) vẫn là lớp chính cho hai luồng đó. Số liệu chọn theo cách CMS gọi API:
// tải lên hàng loạt, lưới thư viện media tải tới 100 ảnh một lần, bản xem trước tự gửi tối đa 1 lần/1,5 giây.
export type RouteRateLimit = RateLimitRule & { group: string };

const minute = 60_000;
const perMinute = (group: string, limit: number): RouteRateLimit => ({ group, limit, windowMs: minute });

const writeMethods = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const adminPrefix = "/api/v1/admin/";

type AdminRequest = { resource: string | undefined; second: string | undefined; third: string | undefined; verb: string; write: boolean };

const adminWriteOrRead = (write: boolean) => write ? perMinute("admin-write", 120) : perMinute("admin-read", 600);
// Đổi mật khẩu/ảnh đại diện, khóa API, sao lưu & phục hồi, dọn nhật ký: hiếm khi dùng, thao tác nặng hoặc nhạy cảm.
const sensitiveResources = new Set(["account", "secrets", "backup", "audit"]);

// Tác vụ tốn CPU/băng thông: tải tệp từ link ngoài, nhập Word, nhập/xuất bảng, kiểm tra SEO.
function isHeavyAdminRequest({ resource, second, third }: AdminRequest) {
  return (resource === "media" && second === "import-url") || (resource === "posts" && third === "word")
    || resource === "data-transfer" || (resource === "leads" && second === "export") || resource === "seo-audit";
}

// Các nhóm riêng của API quản trị theo thứ tự xét; không khớp nhóm nào thì là nhóm ghi/đọc thường.
const adminRules: Array<[(request: AdminRequest) => boolean, (request: AdminRequest) => RouteRateLimit]> = [
  // Chặn dò mật khẩu hàng loạt trước khi tới quota PostgreSQL (mỗi lần thử tốn một lần ghi DB và một lần băm scrypt).
  [({ resource, verb }) => resource === "session" && verb === "POST", () => perMinute("login", 20)],
  // Tải bản sao lưu lên theo từng mảnh 4 MB (tệp 1 GB là 256 request): nhóm riêng. Mở phiên (có mật khẩu) và hoàn tất vẫn là "sensitive" bên dưới.
  [({ resource, second, verb }) => resource === "backup" && second === "upload" && verb === "PUT", () => perMinute("backup-upload", 600)],
  // Tùy chỉnh thanh bên lưu ngay mỗi lần kéo thả/ẩn/ghim (đã gộp ở CMS): nhóm ghi thường, không phải nhóm nhạy cảm.
  [({ resource, second }) => resource === "account" && second === "preferences", ({ write }) => adminWriteOrRead(write)],
  [({ resource, write }) => sensitiveResources.has(resource ?? "") && write, () => perMinute("sensitive", 20)],
  [isHeavyAdminRequest, () => perMinute("heavy", 20)],
  // Tải tệp lên thư viện media: cho phép tải hàng loạt.
  [({ resource, second, verb }) => resource === "media" && verb === "POST" && second === undefined, () => perMinute("upload", 60)],
];

function adminRateLimit(pathname: string, verb: string, write: boolean) {
  const [resource, second, third] = pathname.slice(adminPrefix.length).split("/");
  const request: AdminRequest = { resource, second, third, verb, write };
  const rule = adminRules.find(([matches]) => matches(request));
  return rule ? rule[1](request) : adminWriteOrRead(write);
}

/** Hạn mức áp cho một request, hoặc null nếu không giới hạn. */
export function rateLimitFor(rawPathname: string, method: string): RouteRateLimit | null {
  const pathname = rawPathname.replace(/\/{2,}/g, "/").replace(/(.)\/+$/, "$1");
  const verb = method.toUpperCase();
  const write = writeMethods.has(verb);

  if (pathname === "/api/health") return null;
  if (pathname.startsWith("/media/")) return perMinute("media", 1_200);
  if (pathname === "/api/v1/leads") return write ? perMinute("lead", 20) : perMinute("api", 300);
  if (pathname.startsWith("/api/v1/public/")) return perMinute("public", 120);
  if (pathname.startsWith(adminPrefix)) return adminRateLimit(pathname, verb, write);
  return perMinute("api", 300);
}

// Một bộ đếm dùng chung cho tiến trình; globalThis để không bị tạo lại mỗi lần nạp lại module khi `next dev`.
const globalForLimiter = globalThis as typeof globalThis & { __iorderApiRateLimiter?: RateLimiter };
export const apiRateLimiter = globalForLimiter.__iorderApiRateLimiter ??= createRateLimiter();

// Công tắc khẩn cấp cho người vận hành khi hạn mức chặn nhầm người dùng thật: đặt RATE_LIMIT_DISABLED=1 rồi khởi động lại api.
export function isRateLimitDisabled(env: Record<string, string | undefined> = process.env) {
  const value = env.RATE_LIMIT_DISABLED?.trim().toLowerCase();
  return value === "1" || value === "true";
}
