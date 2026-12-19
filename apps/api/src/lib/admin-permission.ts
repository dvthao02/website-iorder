import { listingPageOwnerModules } from "@iorder/shared/server/pages/pages.contract";
import { transferDatasetModules } from "@iorder/shared/server/data-transfer/data-transfer.contract";
import { cmsModules, cmsPermissions, hasAnyCmsPermission, isSuperAdmin, type CmsAction, type CmsActor, type CmsModuleKey, type CmsPermissionCode } from "@iorder/shared/server/auth/permissions";

export const adminMutationMethods = new Set(["POST", "PUT", "PATCH", "DELETE"]);

// First path segment after /api/v1/admin → permission module.
const resourceModules: Record<string, CmsModuleKey> = {
  dashboard: "dashboard",
  // Chi tiết người truy cập của trang Thống kê truy cập (nguồn, vị trí, thiết bị): cùng quyền dashboard.view với số liệu ở Tổng quan.
  analytics: "dashboard",
  "tim-kiem": "dashboard",
  notifications: "dashboard",
  pages: "pages",
  posts: "posts",
  // Tác giả bài viết (hồ sơ công khai) thuộc mô-đun Bài viết, dùng chung quyền posts.*.
  authors: "posts",
  offerings: "offerings",
  equipment: "equipment",
  "support-downloads": "support_downloads",
  supporting: "supporting",
  media: "media",
  taxonomy: "taxonomy",
  navigation: "navigation",
  redirects: "redirects",
  leads: "leads",
  audit: "audit",
  users: "users",
  roles: "roles",
  profile: "settings",
  "publishing-config": "settings",
  "footer-config": "settings",
  // Website nhánh (danh sách, khung từng nhánh /[id]/frame): xem = settings.view, bật/tắt và lưu khung = settings.update; xóa hẳn (DELETE) không có quyền settings.delete nên chỉ Super Admin.
  "branch-sites": "settings",
  "external-links": "settings",
  "consult-popup": "settings",
  "consult-form": "settings",
  "promotion-popup": "settings",
  // Bản dịch nội dung công khai: xem/xuất cùng quyền xem cài đặt, nhập file cần settings.update (xem requiredAdminPermissions).
  translations: "settings",
  // Cùng quyền với màn "Kiểm tra xuất bản" chứa nó; service tự lọc nội dung theo quyền xem từng module.
  "seo-audit": "settings",
  // Số liệu tìm kiếm đọc từ Google Search Console (chỉ đọc), cùng quyền với màn "Kiểm tra xuất bản".
  "search-console": "settings",
  // Sao lưu (xem lịch sử, chỉ đọc) là thông tin hạ tầng: gồm đường dẫn thư mục trên máy chủ và tên database, nên cùng quyền system.view với Tình trạng
  // hệ thống thay vì settings.view (quyền của người sửa nội dung và cấu hình). Module system chỉ có view nên POST/PUT/DELETE chỉ Super Admin.
  backup: "system",
  // Tình trạng hệ thống (database, kho tệp, website, tài nguyên máy chủ…): thông tin vận hành, quyền riêng system.view. Chỉ có GET.
  "system-status": "system",
  // Nhật ký lỗi của Backend (lỗi nặng kèm stack, đường dẫn, mã request): cũng là thông tin vận hành nên cùng quyền system.view. Xóa chỉ Super Admin (module system không có delete).
  "error-logs": "system",
  // Địa chỉ IP khách truy cập (dữ liệu cá nhân): cùng quyền system.view với Nhật ký lỗi, nên người sửa nội dung và marketing không thấy. Chỉ có GET.
  "visitor-ips": "system",
  // Dọn thùng rác (xem trước và xóa hẳn media, nội dung đã xóa) từ Tình trạng hệ thống: xóa không hoàn tác nên chỉ Super Admin (module system chỉ có view, POST không ánh xạ quyền nào).
  "system-maintenance": "system",
};

export const revisionTargetModules = {
  posts: "posts",
  offerings: "offerings",
  pages: "pages",
  equipment: "equipment",
  navigation: "navigation",
  downloads: "support_downloads",
} as const satisfies Record<string, CmsModuleKey>;

// POST on these resources creates or updates depending on body.id; the route
// handler narrows the check to the exact action.
const upsertResources = new Set(["pages", "equipment", "supporting", "taxonomy", "authors", "redirects", "users", "roles"]);

const methodActions: Record<string, CmsAction> = { GET: "view", HEAD: "view", POST: "create", PUT: "update", PATCH: "update", DELETE: "delete" };

function permissionsFor(module: CmsModuleKey, actions: CmsAction[]): CmsPermissionCode[] {
  const allowed = cmsModules.find((item) => item.key === module)?.actions as readonly CmsAction[] | undefined;
  return actions.filter((action) => allowed?.includes(action)).map((action) => `${module}.${action}` as CmsPermissionCode);
}

/** Yêu cầu tới /api/v1/admin đã tách sẵn: mục đầu (resource), mục thứ hai, phương thức viết hoa và hành động tương ứng. */
type AdminRequest = { resource: string; sub: string | undefined; segments: string[]; method: string; action: CmsAction | undefined };
/** Một luật quyền: danh sách quyền (cần ít nhất một; rỗng = chỉ Super Admin), null (route tự kiểm), hoặc undefined khi luật không áp dụng. */
type PermissionRule = (request: AdminRequest) => CmsPermissionCode[] | null | undefined;

const settingsUpdate = () => permissionsFor("settings", ["update"]);
const settingsView = () => permissionsFor("settings", ["view"]);
// Mọi quyền xem: màn tự lọc từng phần theo quyền, nên có quyền xem bất kỳ là mở được.
const anyViewPermission = () => cmsPermissions.filter((permission) => permission.code.endsWith(".view")).map((permission) => permission.code);
const listingOwners = (action: CmsAction) => listingPageOwnerModules.flatMap((module) => permissionsFor(module, [action]));
/** Chỉ một phương thức được phép (trả `allowed`), phương thức khác chỉ Super Admin. */
const onlyMethod = (request: AdminRequest, method: string, allowed: () => CmsPermissionCode[]) => request.method === method ? allowed() : [];

// Luật xét trước khi đổi phương thức sang hành động (có cả route tự kiểm quyền).
const routeRules: PermissionRule[] = [
  ({ resource }) => resource === "session" || resource === "account" ? null : undefined,
  // Trạng thái bật/tắt website nhánh: thanh bên CMS của mọi người cần (ẩn nhánh đã xóa), website công khai cũng thể hiện nên không bí mật.
  // Route tự kiểm đăng nhập; chỉ có GET.
  ({ resource, sub, method }) => resource === "branch-sites" && sub === "status" ? (method === "GET" ? null : []) : undefined,
  // Tạo website nhánh mới (POST /branch-sites): module settings không có quyền tạo riêng nên dùng quyền sửa cài đặt.
  ({ resource, sub, method }) => resource === "branch-sites" && !sub && method === "POST" ? settingsUpdate() : undefined,
  (request) => request.resource === "builder-preview" ? onlyMethod(request, "POST", () => [...permissionsFor("pages", ["view", "create"]), ...permissionsFor("offerings", ["view", "create"]), ...permissionsFor("equipment", ["view", "create"]), ...permissionsFor("posts", ["view", "create"]), ...listingOwners("view")]) : undefined,
  // Hỏi Google tình trạng từng trang (màn Google Search Console): chỉ đọc trên Google nhưng tốn lượt gọi, nên cần quyền sửa cài đặt.
  (request) => request.resource === "search-console" && request.sub === "sitemaps" ? onlyMethod(request, "DELETE", settingsUpdate) : undefined,
  ({ resource, sub, method }) => resource === "search-console" && sub === "index-status" ? (method === "POST" ? settingsUpdate() : settingsView()) : undefined,
  // Xem trước bản nháp: route tự kiểm quyền xem đúng module của nội dung; ở đây chỉ cần có quyền xem một trong các module đó.
  (request) => request.resource === "preview" ? onlyMethod(request, "POST", () => [...permissionsFor("posts", ["view"]), ...permissionsFor("pages", ["view"]), ...permissionsFor("offerings", ["view"]), ...listingOwners("view")]) : undefined,
];

function revisionPermissions({ sub, action }: AdminRequest) {
  const targetModule = revisionTargetModules[sub as keyof typeof revisionTargetModules];
  const revisionAction = action === "view" ? "view" : "update";
  if (!targetModule) return [];
  // Trang danh sách (/news, /equipment…) cũng do module sở hữu sửa; route tự thu hẹp theo slug của trang.
  if (targetModule === "pages") return [...permissionsFor("pages", [revisionAction]), ...listingOwners(revisionAction)];
  return permissionsFor(targetModule, [revisionAction]);
}

// Bản dịch: nhập file là POST nhưng là sửa nội dung công khai chứ không phải tạo mới, mà module settings chỉ có view/update.
function translationPermissions({ action }: AdminRequest) {
  if (action === "view") return settingsView();
  return action === "create" || action === "update" ? settingsUpdate() : [];
}

// Xuất/nhập file theo bảng: quyền của module sở hữu bảng (xuất = view; nhập = create hoặc update, route kiểm từng dòng).
function transferPermissions({ sub, segments, method, action }: AdminRequest) {
  const transferModule = transferDatasetModules[sub as keyof typeof transferDatasetModules];
  if (!transferModule) return [];
  // POST …/<bảng>/export: xuất theo phạm vi (danh sách mục gửi trong thân), như GET nên chỉ cần quyền xem.
  if (segments[2] === "export") return segments.length === 3 && method === "POST" ? permissionsFor(transferModule, ["view"]) : [];
  if (action === "view") return permissionsFor(transferModule, ["view"]);
  return action === "create" ? permissionsFor(transferModule, ["create", "update"]) : [];
}

// Đề xuất từ khóa chính (CMS › Từ khóa SEO): xem cần quyền xem sản phẩm hoặc thiết bị; duyệt (POST) cần quyền sửa một trong hai, route kiểm đúng loại từng mục.
function seoKeywordPermissions({ segments, action }: AdminRequest) {
  if (segments.length !== 1) return [];
  if (action === "view") return [...permissionsFor("offerings", ["view"]), ...permissionsFor("equipment", ["view"])];
  return action === "create" ? [...permissionsFor("offerings", ["update"]), ...permissionsFor("equipment", ["update"]), ...permissionsFor("pages", ["update"]), ...permissionsFor("posts", ["update"])] : [];
}

// Quyền theo mô-đun sở hữu resource; POST trên resource tạo-hoặc-sửa nhận cả create lẫn update.
function modulePermissions({ resource, action }: AdminRequest & { action: CmsAction }) {
  const resourceModule = resourceModules[resource];
  if (!resourceModule) return [];
  const required = permissionsFor(resourceModule, action === "create" && upsertResources.has(resource) ? ["create", "update"] : [action]);
  // Listing pages (/news, /equipment…) are also editable by their owning module;
  // the pages route handler narrows this to the exact page.
  // PATCH (đổi trạng thái) cũng vậy: route kiểm đúng quyền sửa + xuất bản theo slug của trang.
  if (resource === "pages" && (action === "view" || action === "create" || action === "update")) return [...required, ...listingOwners(action === "view" ? "view" : "update")];
  return required;
}

// Luật xét sau khi phương thức đã có hành động (GET = view, POST = create…); không luật nào khớp thì dùng quyền của mô-đun.
const actionRules: PermissionRule[] = [
  // Gộp liên hệ trùng thực chất là xóa các liên hệ cũ (chuyển nội dung sang liên hệ giữ lại): cùng quyền với xóa liên hệ.
  (request) => request.resource === "leads" && request.sub === "merge" ? onlyMethod(request, "POST", () => permissionsFor("leads", ["delete"])) : undefined,
  // Khóa / mở khóa bài viết là quyền riêng (posts.lock), không phải quyền sửa: người sửa được bài chưa chắc được mở khóa bài đã khóa.
  (request) => request.resource === "posts" && request.segments[2] === "lock" ? onlyMethod(request, "POST", () => permissionsFor("posts", ["lock"])) : undefined,
  (request) => request.resource === "revisions" ? revisionPermissions(request) : undefined,
  // Dashboard, global search and notifications filter every section by permission themselves; any view right opens them.
  ({ resource, action }) => ["dashboard", "tim-kiem", "notifications"].includes(resource) && action === "view" ? anyViewPermission() : undefined,
  // Đọc/xóa thông báo chỉ đổi trạng thái riêng của người đang xem (không đổi nội dung nào): ai mở được chuông thì thao tác được.
  ({ resource, action }) => resource === "notifications" && action === "create" ? anyViewPermission() : undefined,
  (request) => request.resource === "translations" ? translationPermissions(request) : undefined,
  (request) => request.resource === "data-transfer" ? transferPermissions(request) : undefined,
  // Danh sách cụm từ khóa mục tiêu (thêm/xóa cụm) là chiến lược SEO của cả website: cùng quyền settings.update như sổ backlink.
  ({ resource, sub, segments, action }) => resource === "seo-keywords" && sub === "targets" ? (segments.length === 2 && (action === "create" || action === "delete") ? settingsUpdate() : []) : undefined,
  (request) => request.resource === "seo-keywords" ? seoKeywordPermissions(request) : undefined,
  // Sổ backlink là việc SEO cùng nhóm Cài đặt website: xem (kể cả xuất CSV) = settings.view; thêm, sửa, xóa, nhập file = settings.update (module settings không có create/delete riêng).
  ({ resource, action }) => resource === "backlinks" ? (action === "view" ? settingsView() : settingsUpdate()) : undefined,
  // Chuyên mục/thẻ là danh mục chọn trong editor bài viết: người sửa bài cần đọc được, còn tạo/sửa/xóa vẫn cần taxonomy.*.
  ({ resource, action }) => resource === "taxonomy" && action === "view" ? [...permissionsFor("taxonomy", ["view"]), ...permissionsFor("posts", ["view"])] : undefined,
];

/** Kết quả của luật đầu tiên áp dụng được; không luật nào áp dụng thì undefined. */
function firstRule(rules: PermissionRule[], request: AdminRequest) {
  for (const rule of rules) {
    const result = rule(request);
    if (result !== undefined) return result;
  }
  return undefined;
}

// Returns the permissions of which the actor needs at least one; an empty list
// means Super Admin only (unknown resource or an action the module lacks).
// Returns null for endpoints that handle their own auth: session (login/logout) and account (any signed-in user
// changes their own password).
export function requiredAdminPermissions(pathname: string, method: string): CmsPermissionCode[] | null {
  const segments = pathname.replace(/^\/api\/v1\/admin\/?/, "").split("/").filter(Boolean);
  const upperMethod = method.toUpperCase();
  const request: AdminRequest = { resource: segments[0] ?? "", sub: segments[1], segments, method: upperMethod, action: methodActions[upperMethod] };
  const routed = firstRule(routeRules, request);
  if (routed !== undefined) return routed;
  const action = request.action;
  if (!action) return [];
  return firstRule(actionRules, request) ?? modulePermissions({ ...request, action });
}

export function actorMayAccess(actor: CmsActor, required: readonly CmsPermissionCode[]) {
  return required.length ? hasAnyCmsPermission(actor, required) : isSuperAdmin(actor);
}
