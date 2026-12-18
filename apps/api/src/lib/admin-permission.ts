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

// Returns the permissions of which the actor needs at least one; an empty list
// means Super Admin only (unknown resource or an action the module lacks).
// Returns null for endpoints that handle their own auth: session (login/logout) and account (any signed-in user
// changes their own password).
export function requiredAdminPermissions(pathname: string, method: string): CmsPermissionCode[] | null {
  const segments = pathname.replace(/^\/api\/v1\/admin\/?/, "").split("/").filter(Boolean);
  const resource = segments[0] ?? "";
  if (resource === "session" || resource === "account") return null;
  // Trạng thái bật/tắt website nhánh: thanh bên CMS của mọi người cần (ẩn nhánh đã xóa), website công khai cũng thể hiện nên không bí mật.
  // Route tự kiểm đăng nhập; chỉ có GET.
  if (resource === "branch-sites" && segments[1] === "status") return method.toUpperCase() === "GET" ? null : [];
  // Tạo website nhánh mới (POST /branch-sites): module settings không có quyền tạo riêng nên dùng quyền sửa cài đặt.
  if (resource === "branch-sites" && !segments[1] && method.toUpperCase() === "POST") return permissionsFor("settings", ["update"]);
  if (resource === "builder-preview") return method.toUpperCase() === "POST" ? [...permissionsFor("pages", ["view", "create"]), ...permissionsFor("offerings", ["view", "create"]), ...permissionsFor("equipment", ["view", "create"]), ...permissionsFor("posts", ["view", "create"]), ...listingPageOwnerModules.flatMap(module => permissionsFor(module, ["view"]))] : [];
  // Xem trước bản nháp: route tự kiểm quyền xem đúng module của nội dung; ở đây chỉ cần có quyền xem một trong các module đó.
  // Hỏi Google tình trạng từng trang (màn Google Search Console): chỉ đọc trên Google nhưng tốn lượt gọi, nên cần quyền sửa cài đặt.
  if (resource === "search-console" && segments[1] === "sitemaps") return method.toUpperCase() === "DELETE" ? permissionsFor("settings", ["update"]) : [];
  if (resource === "search-console" && segments[1] === "index-status") return method.toUpperCase() === "POST" ? permissionsFor("settings", ["update"]) : permissionsFor("settings", ["view"]);
  if (resource === "preview") return method.toUpperCase() === "POST" ? [...permissionsFor("posts", ["view"]), ...permissionsFor("pages", ["view"]), ...permissionsFor("offerings", ["view"]), ...listingPageOwnerModules.flatMap((module) => permissionsFor(module, ["view"]))] : [];

  const action = methodActions[method.toUpperCase()];
  if (!action) return [];

  // Gộp liên hệ trùng thực chất là xóa các liên hệ cũ (chuyển nội dung sang liên hệ giữ lại): cùng quyền với xóa liên hệ.
  if (resource === "leads" && segments[1] === "merge") return method.toUpperCase() === "POST" ? permissionsFor("leads", ["delete"]) : [];

  // Khóa / mở khóa bài viết là quyền riêng (posts.lock), không phải quyền sửa: người sửa được bài chưa chắc được mở khóa bài đã khóa.
  if (resource === "posts" && segments[2] === "lock") return method.toUpperCase() === "POST" ? permissionsFor("posts", ["lock"]) : [];

  if (resource === "revisions") {
    const targetModule = revisionTargetModules[segments[1] as keyof typeof revisionTargetModules];
    const revisionAction = action === "view" ? "view" : "update";
    if (!targetModule) return [];
    // Trang danh sách (/news, /equipment…) cũng do module sở hữu sửa; route tự thu hẹp theo slug của trang.
    if (targetModule === "pages") return [...permissionsFor("pages", [revisionAction]), ...listingPageOwnerModules.flatMap((module) => permissionsFor(module, [revisionAction]))];
    return permissionsFor(targetModule, [revisionAction]);
  }

  // Dashboard, global search and notifications filter every section by permission themselves; any view right opens them.
  if ((resource === "dashboard" || resource === "tim-kiem" || resource === "notifications") && action === "view") return cmsPermissions.filter((permission) => permission.code.endsWith(".view")).map((permission) => permission.code);
  // Đọc/xóa thông báo chỉ đổi trạng thái riêng của người đang xem (không đổi nội dung nào): ai mở được chuông thì thao tác được.
  if (resource === "notifications" && action === "create") return cmsPermissions.filter((permission) => permission.code.endsWith(".view")).map((permission) => permission.code);

  // Bản dịch: nhập file là POST nhưng là sửa nội dung công khai chứ không phải tạo mới, mà module settings chỉ có view/update.
  if (resource === "translations") return action === "view" ? permissionsFor("settings", ["view"]) : action === "create" || action === "update" ? permissionsFor("settings", ["update"]) : [];

  // Xuất/nhập file theo bảng: quyền của module sở hữu bảng (xuất = view; nhập = create hoặc update, route kiểm từng dòng).
  if (resource === "data-transfer") {
    const transferModule = transferDatasetModules[segments[1] as keyof typeof transferDatasetModules];
    if (!transferModule) return [];
    // POST …/<bảng>/export: xuất theo phạm vi (danh sách mục gửi trong thân), như GET nên chỉ cần quyền xem.
    if (segments[2] === "export") return segments.length === 3 && method.toUpperCase() === "POST" ? permissionsFor(transferModule, ["view"]) : [];
    return action === "view" ? permissionsFor(transferModule, ["view"]) : action === "create" ? permissionsFor(transferModule, ["create", "update"]) : [];
  }

  // Đề xuất từ khóa chính (CMS › Từ khóa SEO): xem cần quyền xem sản phẩm hoặc thiết bị; duyệt (POST) cần quyền sửa một trong hai, route kiểm đúng loại từng mục.
  // Danh sách cụm từ khóa mục tiêu (thêm/xóa cụm) là chiến lược SEO của cả website: cùng quyền settings.update như sổ backlink.
  if (resource === "seo-keywords" && segments[1] === "targets") return segments.length === 2 && (action === "create" || action === "delete") ? permissionsFor("settings", ["update"]) : [];
  if (resource === "seo-keywords") return segments.length !== 1 ? [] : action === "view" ? [...permissionsFor("offerings", ["view"]), ...permissionsFor("equipment", ["view"])] : action === "create" ? [...permissionsFor("offerings", ["update"]), ...permissionsFor("equipment", ["update"]), ...permissionsFor("pages", ["update"]), ...permissionsFor("posts", ["update"])] : [];
  // Sổ backlink là việc SEO cùng nhóm Cài đặt website: xem (kể cả xuất CSV) = settings.view; thêm, sửa, xóa, nhập file = settings.update (module settings không có create/delete riêng).
  if (resource === "backlinks") return action === "view" ? permissionsFor("settings", ["view"]) : permissionsFor("settings", ["update"]);

  // Chuyên mục/thẻ là danh mục chọn trong editor bài viết: người sửa bài cần đọc được, còn tạo/sửa/xóa vẫn cần taxonomy.*.
  if (resource === "taxonomy" && action === "view") return [...permissionsFor("taxonomy", ["view"]), ...permissionsFor("posts", ["view"])];

  const resourceModule = resourceModules[resource];
  if (!resourceModule) return [];
  const required = permissionsFor(resourceModule, action === "create" && upsertResources.has(resource) ? ["create", "update"] : [action]);
  // Listing pages (/news, /equipment…) are also editable by their owning module;
  // the pages route handler narrows this to the exact page.
  // PATCH (đổi trạng thái) cũng vậy: route kiểm đúng quyền sửa + xuất bản theo slug của trang.
  if (resource === "pages" && (action === "view" || action === "create" || action === "update")) {
    return [...required, ...listingPageOwnerModules.flatMap((module) => permissionsFor(module, [action === "view" ? "view" : "update"]))];
  }
  return required;
}

export function actorMayAccess(actor: CmsActor, required: readonly CmsPermissionCode[]) {
  return required.length ? hasAnyCmsPermission(actor, required) : isSuperAdmin(actor);
}
