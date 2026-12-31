// Permission catalog is code (synced to the `permissions` table by seed-admin);
// roles are data that admins edit in the CMS. A permission is `<module>.<action>`.
export const cmsActionLabels = {
  view: "Xem",
  create: "Tạo",
  update: "Sửa",
  delete: "Xóa",
  publish: "Xuất bản",
  lock: "Khóa",
} as const;

export type CmsAction = keyof typeof cmsActionLabels;

export const cmsModules = [
  { key: "dashboard", name: "Tổng quan & thống kê", actions: ["view"] },
  { key: "pages", name: "Trang website", actions: ["view", "create", "update", "delete", "publish"] },
  {
    key: "posts", name: "Bài viết, tin tức & hướng dẫn", actions: ["view", "create", "update", "delete", "publish", "lock"],
    hint: "Khóa: khóa một bài để không ai sửa hay xóa được (kể cả người tạo) cho tới khi người có quyền Khóa mở khóa. Bài khóa vẫn hiển thị trên website.",
  },
  { key: "offerings", name: "Sản phẩm & Giải pháp", actions: ["view", "create", "update", "delete", "publish"] },
  { key: "equipment", name: "Thiết bị", actions: ["view", "create", "update", "delete", "publish"] },
  { key: "support_downloads", name: "Tệp cài đặt (khách tải về)", actions: ["view", "create", "update", "delete", "publish"] },
  { key: "supporting", name: "Đối tác & Đánh giá", actions: ["view", "create", "update", "delete", "publish"] },
  { key: "media", name: "Thư viện media", actions: ["view", "create", "update", "delete"] },
  { key: "taxonomy", name: "Chuyên mục & Thẻ", actions: ["view", "create", "update", "delete"] },
  { key: "navigation", name: "Menu & Điều hướng", actions: ["view", "update"] },
  { key: "settings", name: "Cài đặt website", actions: ["view", "update"] },
  { key: "redirects", name: "Chuyển hướng URL", actions: ["view", "create", "update", "delete"] },
  { key: "smart_qr", name: "Smart QR", actions: ["view", "create", "update", "delete"] },
  {
    key: "leads", name: "Khách hàng tiềm năng", actions: ["view", "update", "delete"],
    hint: "Sửa: đổi trạng thái, ghi chú, giao việc, sửa thông tin khách. Xóa: xóa liên hệ rác (xóa cả thông tin khách) và gộp liên hệ trùng. Người được giao liên hệ cần quyền Sửa.",
  },
  { key: "audit", name: "Nhật ký hoạt động", actions: ["view"] },
  { key: "system", name: "Tình trạng hệ thống", actions: ["view"] },
  { key: "users", name: "Người dùng CMS", actions: ["view", "create", "update", "delete"] },
  { key: "roles", name: "Vai trò & quyền", actions: ["view", "create", "update", "delete"] },
] as const satisfies ReadonlyArray<{ key: string; name: string; actions: readonly CmsAction[]; /** Chú thích ngắn hiện dưới tên mô-đun trong ma trận quyền, cho quyền khó đoán nghĩa. */ hint?: string }>;

export type CmsModule = (typeof cmsModules)[number];
export type CmsModuleKey = CmsModule["key"];
export type CmsPermissionCode = { [M in CmsModule as M["key"]]: `${M["key"]}.${M["actions"][number]}` }[CmsModuleKey];

export const cmsPermissions = cmsModules.flatMap((module) => module.actions.map((action) => ({
  code: `${module.key}.${action}` as CmsPermissionCode,
  name: `${cmsActionLabels[action]} — ${module.name}`,
  description: null,
})));

const permissionCodes = new Set<string>(cmsPermissions.map((permission) => permission.code));

export function isCmsPermissionCode(value: string): value is CmsPermissionCode {
  return permissionCodes.has(value);
}

export const superAdminRoleCode = "admin";

function all(...modules: CmsModuleKey[]) {
  return cmsModules.filter((module) => modules.includes(module.key)).flatMap((module) => module.actions.map((action) => `${module.key}.${action}` as CmsPermissionCode));
}
function only(actions: readonly CmsAction[], ...modules: CmsModuleKey[]) {
  return cmsModules.filter((module) => modules.includes(module.key))
    .flatMap((module) => module.actions.filter((action) => actions.includes(action)).map((action) => `${module.key}.${action}` as CmsPermissionCode));
}

const contentModules = ["pages", "posts", "offerings", "equipment", "support_downloads", "supporting", "media", "taxonomy"] as const;

// Defaults are created once; after that admins own each role's permissions.
export const defaultCmsRoles: ReadonlyArray<{ code: string; name: string; description: string; permissions: readonly CmsPermissionCode[] }> = [
  { code: superAdminRoleCode, name: "Super Admin", description: "Toàn quyền hệ thống. Không thể sửa hoặc xóa.", permissions: cmsPermissions.map((permission) => permission.code) },
  { code: "content_manager", name: "Quản lý nội dung", description: "Soạn, xuất bản nội dung và quản lý cấu hình website.", permissions: [...only(["view"], "dashboard"), ...all(...contentModules, "navigation", "settings", "redirects", "smart_qr")] },
  { code: "content_lead", name: "Trưởng nhóm nội dung", description: "Soạn, duyệt, xuất bản và khóa/mở khóa mọi nội dung; không đụng cấu hình hệ thống, người dùng, vai trò.", permissions: [...only(["view"], "dashboard"), ...all(...contentModules), ...only(["view"], "navigation", "redirects")] },
  { code: "editor", name: "Biên tập viên", description: "Soạn và sửa bản nháp, không xuất bản.", permissions: [...only(["view"], "dashboard"), ...only(["view", "create", "update", "delete"], ...contentModules)] },
  { code: "publisher", name: "Xuất bản viên", description: "Duyệt và xuất bản nội dung.", permissions: [...only(["view"], "dashboard", ...contentModules), ...only(["update", "publish"], "pages", "posts", "offerings", "equipment", "support_downloads")] },
  { code: "marketing", name: "Marketing & SEO", description: "Nội dung, menu, cấu hình và chuyển hướng.", permissions: [...only(["view"], "dashboard"), ...all("pages", "posts", "offerings", "media", "navigation", "settings", "redirects", "smart_qr")] },
  { code: "support", name: "Chăm sóc khách hàng", description: "Xử lý khách hàng tiềm năng.", permissions: [...only(["view"], "dashboard", "media"), ...all("leads")] },
  { code: "analyst", name: "Phân tích", description: "Chỉ xem.", permissions: only(["view"], ...cmsModules.map((module) => module.key).filter((key) => key !== "users" && key !== "roles" && key !== "system")) },
  // Chỉ theo dõi: thấy tình trạng hệ thống, sao lưu (xem lịch sử; chạy/phục hồi vẫn chỉ Super Admin) và nhật ký; không sửa nội dung, không quản lý người dùng hay vai trò.
  { code: "sysops", name: "Vận hành hệ thống", description: "Theo dõi tình trạng hệ thống, sao lưu và nhật ký hoạt động. Chỉ xem: không sửa nội dung, không quản lý người dùng.", permissions: only(["view"], "dashboard", "audit", "system") },
];

export type CmsActor = { role?: string; permissions: readonly string[] };

export function isSuperAdmin(actor: CmsActor) {
  return actor.role === superAdminRoleCode;
}

export function hasCmsPermission(actor: CmsActor, permission: CmsPermissionCode) {
  return isSuperAdmin(actor) || actor.permissions.includes(permission);
}

export function hasAnyCmsPermission(actor: CmsActor, permissions: readonly CmsPermissionCode[]) {
  return permissions.some((permission) => hasCmsPermission(actor, permission));
}
