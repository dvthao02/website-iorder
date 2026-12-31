import {
  Activity,
  BarChart3,
  BookOpen,
  Bug,
  Building2,
  ClipboardCheck,
  DatabaseBackup,
  Download,
  FileText,
  FileUp,
  Globe,
  History,
  Home,
  Image,
  Languages,
  LayoutDashboard,
  LayoutTemplate,
  Library,
  Link2,
  Link as LinkIcon,
  Mail,
  MessageSquareText,
  Megaphone,
  Newspaper,
  Package,
  PanelTop,
  PanelsTopLeft,
  Plus,
  QrCode,
  Rocket,
  SearchCheck,
  Settings2,
  ShieldCheck,
  Star,
  Tags,
  UserCog,
  Users,
  UsersRound,
  type LucideIcon,
} from "lucide-react";

import { hasAnyCmsPermission, hasCmsPermission, isSuperAdmin, type CmsActor, type CmsPermissionCode } from "@iorder/shared/server/auth/permissions";
import type { LandingSiteSummary } from "@iorder/shared/server/landing-sites/landing-sites.contract";

// Mô hình thanh điều hướng của CMS: một nguồn duy nhất cho thanh bên, thanh vị trí và mọi nơi cần biết "người này mở được trang đó không"
// (ví dụ lối tắt ở màn Tình trạng hệ thống). Không phụ thuộc React/trình duyệt nên test được trực tiếp.

// `href` có thể kèm query (`/admin/media?type=images`): mục chỉ sáng khi URL có đủ các tham số đó, và mục khớp nhiều tham số hơn thắng.
// `hint`: chữ phụ nhạt bên phải tên (đường dẫn công khai của trang đó trên website, tên miền của landing page).
// `permission` may list several codes: the item shows when the user has any of them.
// `subPages`: màn thuộc về mục này nhưng không có dòng riêng trên sidebar; vẫn làm sáng mục và thêm nhãn vào thanh vị trí.
// `fallback`: người không có quyền của mục nhưng có quyền vào một màn con thì thấy mục trỏ thẳng tới màn con đó.
export type NavigationItem = { href: string; label: string; hint?: string; icon: LucideIcon; matchesChildRoutes?: boolean; permission?: CmsPermissionCode | CmsPermissionCode[]; superAdminOnly?: boolean; subPages?: Array<{ href: string; label?: string }>; fallback?: { href: string; label: string; permission: CmsPermissionCode } };

// Thư mục con trong một nhóm (Trang website, Cài đặt website): gập/mở được, các mục bên trong thụt vào một cấp.
export type NavigationFolder = { id: string; label: string; icon: LucideIcon; items: NavigationEntry[] };
export type NavigationEntry = NavigationItem | NavigationFolder;

// `action`: nút biểu tượng nhỏ cạnh tên nhóm (Landing page › “+” mở màn thêm/quản lý), không chiếm một dòng của thanh bên.
// Vẫn là một mục bình thường khi xét quyền, đường dẫn trùng và mục đang chọn.
export type NavigationGroup = { id: string; label: string; icon: LucideIcon; items: NavigationEntry[]; action?: NavigationItem & { actionLabel: string } };

export function isNavigationFolder(entry: NavigationEntry): entry is NavigationFolder {
  return "items" in entry;
}

/** Mọi mục (không tính thư mục) theo đúng thứ tự trên thanh bên. */
export function flattenNavigation(entries: NavigationEntry[]): NavigationItem[] {
  return entries.flatMap((entry) => isNavigationFolder(entry) ? flattenNavigation(entry.items) : [entry]);
}

/** Các mục của một nhóm, kể cả nút cạnh tên nhóm (đặt cuối). */
export function groupItems(group: NavigationGroup): NavigationItem[] {
  return group.action ? [...flattenNavigation(group.items), group.action] : flattenNavigation(group.items);
}

/**
 * Landing page chạy tên miền riêng (ProEVC ở proevc.vn): không thuộc cây trang của iOrder.vn nên là nhóm ngang cấp "Website iOrder.vn". Mỗi landing là một
 * mục mở /admin/landing-sites/<mã>, mọi phần quản lý nằm trong một màn. Danh sách lấy từ Backend mỗi lượt vẽ trang (layout).
 */
export type LandingNavigationSite = Pick<LandingSiteSummary, "code" | "name" | "domain" | "isEnabled">;
export const landingAdminHref = (code: string) => `/admin/landing-sites/${code}`;

/** Thêm từng landing page vào nhóm "Landing page"; chữ phụ là tên miền, hoặc "Tắt" khi khách chưa mở được. */
export function applyLandingSites(groups: NavigationGroup[], sites: readonly LandingNavigationSite[]): NavigationGroup[] {
  return groups.map((group) => group.id === "landing-sites" ? { ...group, items: sites.map((site): NavigationItem => ({ href: landingAdminHref(site.code), label: site.name, icon: Rocket, hint: site.isEnabled ? site.domain ?? undefined : "Tắt", permission: "settings.view" })) } : group);
}

function ensureUniqueNavigationPaths(groups: NavigationGroup[]) {
  const assignedPaths = new Map<string, string>();

  for (const item of groups.flatMap(groupItems)) {
    const existingLabel = assignedPaths.get(item.href);
    if (existingLabel) throw new Error(`Đường dẫn quản trị ${item.href} đang được dùng cho cả “${existingLabel}” và “${item.label}”.`);
    assignedPaths.set(item.href, item.label);
  }

  return groups;
}

export const navigationGroups = ensureUniqueNavigationPaths([
  // Thứ tự theo công việc của người vận hành: theo dõi → nội dung và cấu hình website iOrder.vn → landing page tên miền riêng
  // → thư viện dùng chung → quản trị người dùng CMS → hệ thống.
  { id: "overview", label: "Tổng quan", icon: LayoutDashboard, items: [
    { href: "/admin", label: "Bảng điều khiển", icon: Home },
    { href: "/admin/leads", label: "Khách hàng tiềm năng", icon: UsersRound, permission: "leads.view" },
    { href: "/admin/analytics", label: "Thống kê truy cập", icon: BarChart3, permission: "dashboard.view" },
    { href: "/admin/search-console", label: "Google Search Console", icon: SearchCheck, permission: "settings.view" },
    { href: "/admin/seo/publish-check", label: "Kiểm tra trước xuất bản", icon: ClipboardCheck, permission: "settings.view" },
    { href: "/admin/seo/keywords", label: "Từ khóa SEO", icon: Tags, permission: ["offerings.view", "equipment.view"] },
    { href: "/admin/seo/backlinks", label: "Backlink", icon: Link2, permission: "settings.view" },
  ] },
  {
    id: "website",
    label: "Website iOrder.vn",
    icon: Globe,
    // Tối đa 3 cấp: nhóm › thư mục › mục. Phần sâu hơn nằm trong màn của mục: tab (cấp 4) rồi danh sách trong tab (cấp 5),
    // ví dụ Sản phẩm › tab Danh mục › Phần mềm iOrder. Đường dẫn công khai hiện bên phải tên mục.
    items: [
      { id: "website-pages", label: "Trang website", icon: PanelsTopLeft, items: [
        { href: "/admin/homepage", label: "Trang chủ", hint: "/", icon: LayoutTemplate, permission: "pages.view" },
        // Màn Sản phẩm: tab Phần mềm iOrder | Giải pháp | Thiết bị | Nhóm thiết bị, mỗi tab là danh sách. Trang sửa từng mục vẫn sáng mục này.
        { href: "/admin/website/products", label: "Sản phẩm", icon: Package, matchesChildRoutes: true, permission: ["offerings.view", "equipment.view"], subPages: [
          { href: "/admin/products", label: "Phần mềm & giải pháp" }, { href: "/admin/products?type=software", label: "Phần mềm iOrder" }, { href: "/admin/products?type=solution", label: "Giải pháp" }, { href: "/admin/solutions", label: "Giải pháp" }, { href: "/admin/equipment", label: "Thiết bị" }, { href: "/admin/equipment?tab=groups", label: "Nhóm thiết bị" }, { href: "/admin/pages?from=products", label: "Trang danh mục" },
        ] },
        { href: "/admin/news", label: "Tin tức", hint: "/news", icon: Newspaper, matchesChildRoutes: true, permission: "posts.view", subPages: [{ href: "/admin/taxonomy", label: "Chuyên mục & Thẻ" }, { href: "/admin/authors", label: "Tác giả" }], fallback: { href: "/admin/taxonomy", label: "Chuyên mục & Thẻ", permission: "taxonomy.view" } },
        { href: "/admin/guides", label: "Hướng dẫn sử dụng", hint: "/support/guides", icon: BookOpen, matchesChildRoutes: true, permission: "posts.view" },
        { href: "/admin/resources", label: "Tệp cài đặt", hint: "/support/setup", icon: Download, matchesChildRoutes: true, permission: "support_downloads.view" },
        // Giới thiệu, Liên hệ, Điều khoản… và trang tự tạo.
        { href: "/admin/pages", label: "Trang nội dung", icon: FileText, matchesChildRoutes: true, permission: "pages.view" },
        { href: "/admin/partners", label: "Đối tác & đánh giá", icon: Star, permission: "supporting.view" },
      ] },
      // Một mục, các phần là tab trong màn: Header (menu đầu trang, nút tư vấn) | Footer (chân trang, menu chân trang) | Chuyển hướng URL.
      { href: "/admin/website/navigation", label: "Giao diện & điều hướng", icon: PanelTop, permission: ["navigation.view", "settings.view", "redirects.view"] },
      { href: "/admin/smart-qr", label: "Smart QR", icon: QrCode, matchesChildRoutes: true, permission: "smart_qr.view" },
      { id: "website-marketing", label: "Tư vấn & quảng cáo", icon: Megaphone, items: [
        { href: "/admin/consult-popup", label: "Biểu mẫu tư vấn", icon: MessageSquareText, permission: "settings.view" },
        { href: "/admin/promotion-popup", label: "Quảng cáo", icon: Megaphone, permission: "settings.view" },
      ] },
      { id: "website-settings", label: "Cài đặt website", icon: Settings2, items: [
        { href: "/admin/company-profile", label: "Thông tin website", icon: Building2, permission: "settings.view" },
        { href: "/admin/seo", label: "Tên miền & SEO", icon: Globe, permission: "settings.view" },
        { href: "/admin/external-links", label: "Liên kết ngoài", icon: LinkIcon, permission: "settings.view" },
        { href: "/admin/translations", label: "Đa ngôn ngữ", icon: Languages, permission: "settings.view" },
      ] },
    ],
  },
  {
    // Ngang cấp với Website iOrder.vn vì chạy tên miền riêng; các mục do applyLandingSites thêm vào. Màn thêm/quản lý là nút “+” cạnh tên nhóm.
    id: "landing-sites",
    label: "Landing page",
    icon: Rocket,
    items: [],
    action: { href: "/admin/landing-sites", label: "Landing page", actionLabel: "Thêm hoặc quản lý landing page", icon: Plus, permission: "settings.view" },
  },
  {
    id: "library",
    label: "Thư viện",
    icon: Library,
    items: [
      // Cùng một màn Thư viện (lọc theo loại); mở /admin/media không lọc cũng sáng Thư viện ảnh.
      { href: "/admin/media?type=images", label: "Thư viện ảnh", icon: Image, permission: "media.view", subPages: [{ href: "/admin/media" }] },
      { href: "/admin/media?type=documents", label: "Tệp tải lên", icon: FileUp, permission: "media.view" },
    ],
  },
  {
    id: "cms",
    label: "Quản trị CMS",
    icon: UserCog,
    items: [
      { href: "/admin/users", label: "Người dùng & phân quyền", icon: Users, permission: ["users.view", "roles.view"] },
      { href: "/admin/audit-log", label: "Nhật ký hoạt động", icon: History, permission: "audit.view" },
    ],
  },
  {
    id: "system",
    label: "Hệ thống",
    icon: ShieldCheck,
    items: [
      // Vận hành (tình trạng, lỗi, sao lưu), cuối cùng là Gmail chỉ Super Admin dùng. Không có màn khóa kết nối riêng: khóa nằm ở màn dùng nó
      // (mã khách Google ở Gmail và Search Console, khóa Umami ở Thống kê truy cập).
      { href: "/admin/system", label: "Tình trạng hệ thống", icon: Activity, permission: "system.view" },
      { href: "/admin/error-log", label: "Nhật ký lỗi", icon: Bug, permission: "system.view" },
      { href: "/admin/backup", label: "Sao lưu & phục hồi", icon: DatabaseBackup, permission: "system.view" },
      { href: "/admin/integrations/gmail", label: "Gmail báo liên hệ", icon: Mail, matchesChildRoutes: true, superAdminOnly: true },
    ],
  },
]);

/** Mọi mục của thanh bên (kể cả nút cạnh tên nhóm), theo thứ tự trên thanh bên. */
export const allNavigationItems = navigationGroups.flatMap(groupItems);

function splitHref(href: string) {
  const index = href.indexOf("?");
  return index < 0 ? { path: href, query: new URLSearchParams() } : { path: href.slice(0, index), query: new URLSearchParams(href.slice(index + 1)) };
}

export function matchesPath(pathname: string, href: string, childRoutes: boolean) {
  return pathname === href || (childRoutes && pathname.startsWith(`${href}/`));
}

// Mức khớp của một đường dẫn mục (kèm query) với URL đang mở: -1 là không khớp; càng nhiều tham số query trùng càng cao, khớp đúng đường dẫn hơn khớp trang con.
function hrefScore(pathname: string, search: URLSearchParams, href: string, childRoutes: boolean) {
  const { path, query } = splitHref(href);
  if (!matchesPath(pathname, path, childRoutes)) return -1;
  for (const [key, value] of query) if (search.get(key) !== value) return -1;
  return query.size * 10 + (pathname === path ? 1 : 0);
}

function itemScore(pathname: string, search: URLSearchParams, item: NavigationItem) {
  const childRoutes = item.matchesChildRoutes === true;
  return Math.max(hrefScore(pathname, search, item.href, childRoutes), ...(item.subPages ?? []).map((page) => hrefScore(pathname, search, page.href, childRoutes)));
}

/** URL đang mở thuộc mục này không (đường dẫn, trang con, subPages; query của mục phải có trong `search`). */
export function isActive(pathname: string, item: NavigationItem, search: URLSearchParams | string = "") {
  return itemScore(pathname, typeof search === "string" ? new URLSearchParams(search) : search, item) >= 0;
}

/** Màn con (subPages) đang mở của mục, khớp cụ thể nhất: để thanh vị trí ghi "Sản phẩm › Thiết bị". */
export function activeSubPage(pathname: string, search: URLSearchParams | string, item: NavigationItem) {
  const params = typeof search === "string" ? new URLSearchParams(search) : search;
  const childRoutes = item.matchesChildRoutes === true;
  if (hrefScore(pathname, params, item.href, childRoutes) >= 0) return undefined;
  let best: { href: string; label?: string } | undefined;
  let bestScore = -1;
  for (const page of item.subPages ?? []) {
    const score = hrefScore(pathname, params, page.href, childRoutes);
    if (score > bestScore) { best = page; bestScore = score; }
  }
  return best;
}

/** Mục đang chọn trong số `items`: mục khớp cụ thể nhất (nhiều tham số query nhất, đúng đường dẫn hơn trang con), hòa thì mục đứng trước. */
export function activeNavigationItem<T extends NavigationItem>(pathname: string, search: URLSearchParams | string, items: T[]): T | undefined {
  const params = typeof search === "string" ? new URLSearchParams(search) : search;
  let best: T | undefined;
  let bestScore = -1;
  for (const item of items) {
    const score = itemScore(pathname, params, item);
    if (score > bestScore) { best = item; bestScore = score; }
  }
  return best;
}

export function canAccessNavigation(administrator: CmsActor, item: NavigationItem) {
  if (item.superAdminOnly) return isSuperAdmin(administrator);
  if (!item.permission) return true;
  return Array.isArray(item.permission) ? hasAnyCmsPermission(administrator, item.permission) : hasCmsPermission(administrator, item.permission);
}

function visibleItem(administrator: CmsActor, item: NavigationItem): NavigationItem | null {
  if (canAccessNavigation(administrator, item)) return item;
  const fallback = item.fallback;
  return fallback && hasCmsPermission(administrator, fallback.permission) ? { href: fallback.href, label: fallback.label, icon: item.icon, permission: fallback.permission } : null;
}

/** Cây mục người này thấy: mục không có quyền bị bỏ (hoặc thay bằng mục dự phòng), thư mục rỗng bị bỏ. */
export function visibleNavigationEntries(administrator: CmsActor, entries: NavigationEntry[]): NavigationEntry[] {
  const visible = entries.flatMap((entry): NavigationEntry[] => {
    if (isNavigationFolder(entry)) {
      const items = visibleNavigationEntries(administrator, entry.items);
      return items.length ? [{ ...entry, items }] : [];
    }
    const item = visibleItem(administrator, entry);
    return item ? [item] : [];
  });
  return visible;
}

/** Danh sách phẳng các mục người này thấy (kể cả mục trong thư mục), theo thứ tự trên thanh bên. */
export function visibleNavigationItems(administrator: CmsActor, entries: NavigationEntry[]): NavigationItem[] {
  return flattenNavigation(visibleNavigationEntries(administrator, entries));
}

/** Các thư mục (từ ngoài vào trong) chứa mục `item` trong `entries`; rỗng nếu mục nằm thẳng trong nhóm. */
export function folderPathOf(entries: NavigationEntry[], item: NavigationItem): string[] {
  for (const entry of entries) {
    if (!isNavigationFolder(entry)) continue;
    if (entry.items.includes(item)) return [entry.id];
    const inner = folderPathOf(entry.items, item);
    if (inner.length) return [entry.id, ...inner];
  }
  return [];
}

/**
 * Người này có mở được trang `href` không (theo đúng quyền hiển thị mục đó trên thanh bên)? Dùng để ẩn lối tắt dẫn tới trang bị chặn
 * thay vì để người dùng bấm rồi nhận "Không có quyền". Đường dẫn không thuộc mục nào thì coi là mở được (không ẩn nhầm).
 */
export function canOpenAdminPath(administrator: CmsActor, href: string) {
  const path = href.split(/[?#]/)[0];
  for (const item of allNavigationItems) {
    if (splitHref(item.href).path === path) return canAccessNavigation(administrator, item);
    if (item.fallback?.href === path) return canAccessNavigation(administrator, item) || hasCmsPermission(administrator, item.fallback.permission);
    if (item.subPages?.some((page) => splitHref(page.href).path === path)) return canAccessNavigation(administrator, item);
  }
  return true;
}
