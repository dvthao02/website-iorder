// Địa chỉ màn hình CMS chứa nơi đang dùng một tệp, để thư viện media mở thẳng tới đó thay vì chỉ liệt kê tên.
// Hàm thuần, không đụng DB. Đường dẫn khớp các route ở apps/admin/src/app/admin/(protected) và `global-search.service.ts`.

export type MediaUsageTarget = {
  entityType: string;
  entityId: string;
  /** Khối trang: `entityId` là mã khối, màn hình soạn mở theo mã trang chứa khối. */
  pageId?: string | null;
  /** Loại bài viết (`guide` mở ở mục Hướng dẫn) hoặc loại catalog (`software` là Sản phẩm, `solution` là Giải pháp). */
  contentType?: string | null;
};

type UsageLink = (target: MediaUsageTarget) => string | undefined;

const pageBlockLink: UsageLink = ({ pageId }) => pageId ? `/admin/pages/${pageId}` : undefined;
// /admin/news/<mã> tự chuyển bài hướng dẫn sang /admin/guides/<mã>, nên thiếu loại bài vẫn tới đúng chỗ.
const postLink: UsageLink = ({ contentType, entityId }) => contentType === "guide" ? `/admin/guides/${entityId}` : `/admin/news/${entityId}`;
const offeringLink: UsageLink = ({ contentType, entityId }) => {
  if (contentType === "software") return `/admin/products/${entityId}`;
  return contentType === "solution" ? `/admin/solutions/${entityId}` : undefined;
};
const fixedLink = (href: string): UsageLink => () => href;

// Loại thực thể (cột entity_type của bảng dùng media) → màn hình CMS chứa nó.
const usageLinks = new Map<string, UsageLink>([
  ["page", ({ entityId }) => `/admin/pages/${entityId}`],
  ["page_block", pageBlockLink],
  ["page_block_content", pageBlockLink],
  ["post", postLink],
  ["post_content", postLink],
  ["offering", offeringLink],
  ["equipment", ({ entityId }) => `/admin/equipment/${entityId}`],
  ["equipment_group", fixedLink("/admin/equipment?tab=groups")],
  ["partner", fixedLink("/admin/partners")],
  ["testimonial", fixedLink("/admin/partners")],
  ["site_profile", fixedLink("/admin/company-profile")],
  ["support_download", ({ entityId }) => `/admin/resources/${entityId}`],
  ["site_setting", fixedLink("/admin/seo")],
  // Logo của website nhánh: `contentType` là mã nhánh.
  ["branch_site", ({ contentType }) => contentType ? `/admin/branch-sites/${contentType}?tab=appearance` : "/admin/branch-sites"],
  ["user", fixedLink("/admin/users")],
  ["author", fixedLink("/admin/authors")],
]);

export function mediaUsageHref(target: MediaUsageTarget): string | undefined {
  return usageLinks.get(target.entityType)?.(target);
}
