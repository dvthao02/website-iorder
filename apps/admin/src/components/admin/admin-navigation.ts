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
  FolderTree,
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
  PlugZap,
  Plus,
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
import { branchSiteStatusOf, type BranchSiteId, type BranchSiteStatus } from "@iorder/shared/server/settings/branch-sites.contract";
import { branchProductsPath, builtInBranchSites, listBranchSites, type BranchSite as BranchSiteConfigEntry } from "@iorder/shared/server/shared/branch-site-paths";
import { branchAdminHref, branchPagesListHref, branchProductsAdminHref, branchSeoAdminHref } from "../../lib/branch-admin";

// Mô hình thanh điều hướng của CMS: một nguồn duy nhất cho thanh bên, thanh vị trí và mọi nơi cần biết "người này mở được trang đó không"
// (ví dụ lối tắt ở màn Tình trạng hệ thống). Không phụ thuộc React/trình duyệt nên test được trực tiếp.

// `href` có thể kèm query (`/admin/pages?type=ev`): mục chỉ sáng khi URL có đủ các tham số đó, và mục khớp nhiều tham số hơn thắng
// (mở /admin/pages?type=ev thì sáng "Trang nội dung EV", không sáng "Trang nội dung").
// `hint`: chữ phụ nhạt bên phải tên (đường dẫn công khai của trang đó trên website).
// `permission` may list several codes: the item shows when the user has any of them.
// `subPages`: màn thuộc về mục này nhưng không có dòng riêng trên sidebar; vẫn làm sáng mục và thêm nhãn vào thanh vị trí.
// `fallback`: người không có quyền của mục nhưng có quyền vào một màn con thì thấy mục trỏ thẳng tới màn con đó.
export type NavigationItem = { href: string; label: string; hint?: string; icon: LucideIcon; matchesChildRoutes?: boolean; permission?: CmsPermissionCode | CmsPermissionCode[]; superAdminOnly?: boolean; subPages?: Array<{ href: string; label?: string }>; fallback?: { href: string; label: string; permission: CmsPermissionCode } };

// Thư mục con trong một nhóm (Website nhánh, từng website nhánh, Cài đặt website): gập/mở được, các mục bên trong thụt vào một cấp.
// `hint` là chữ phụ nhạt cạnh tên (đường dẫn của website nhánh); `badge` là nhãn trạng thái nhỏ (website nhánh đang tắt).
export type NavigationFolder = { id: string; label: string; icon: LucideIcon; hint?: string; badge?: string; items: NavigationEntry[] };
export type NavigationEntry = NavigationItem | NavigationFolder;

// `action`: nút biểu tượng nhỏ cạnh tên nhóm (Website nhánh › “+” mở màn thêm/quản lý nhánh), không chiếm một dòng của thanh bên.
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
 * Website nhánh: website con nằm dưới một đường dẫn của iOrder.vn (iOrder EV ở /ev), không phải website độc lập. Trên thanh bên mỗi nhánh
 * là một thư mục (cấp 2) trong nhóm "Website nhánh" (ngang cấp Website iOrder.vn), các phần của nhánh là mục (cấp 3) giống website chính:
 * Trang website, Sản phẩm (nhánh có sản phẩm), Giao diện & điều hướng, Cài đặt website. Phần nằm trong màn chính của nhánh
 * (/admin/branch-sites/<id>) dùng `?tab=`. `subPages`: các màn dùng chung đã lọc theo nhánh (trang, thiết bị) hoặc mở từ nhánh
 * (`?from=<id>`), để mục của nhánh vẫn sáng và thanh vị trí dẫn về nhánh. Danh sách nhánh là khuôn ở shared (`listBranchSites()`: nhánh có sẵn
 * trong mã và nhánh tạo ở CMS › Website nhánh, nạp lại mỗi lượt vẽ trang); nhánh có sẵn có thể khai báo biểu tượng và mô tả riêng ở `branchSiteAppearance`.
 */
export type BranchSection = { value: string; label: string; description: string; icon: LucideIcon; href: string; permission: CmsPermissionCode; matchesChildRoutes?: boolean; subPages?: Array<{ href: string; label?: string }> };
export type BranchSite = { id: BranchSiteId; label: string; path: string; icon: LucideIcon; description: string; href: string; permission: CmsPermissionCode; sections: BranchSection[] };

/** Biểu tượng và mô tả của từng nhánh trên thanh bên và ở CMS › Website nhánh (nhánh chưa khai báo dùng mặc định). */
const branchSiteAppearance: Partial<Record<BranchSiteId, { icon: LucideIcon; description: string }>> = {
  ev: { icon: PlugZap, description: "Trạm sạc xe điện: trang giới thiệu, danh mục sản phẩm và đầu trang, chân trang riêng." },
};

function branchSiteNavigation(config: BranchSiteConfigEntry): BranchSite {
  const appearance = branchSiteAppearance[config.id];
  const products = branchProductsPath(config);
  return {
    id: config.id,
    label: config.name,
    path: config.path,
    icon: appearance?.icon ?? Globe,
    description: appearance?.description ?? `Website nhánh tại ${config.path}: trang, đầu trang và chân trang riêng.`,
    href: branchAdminHref(config),
    permission: "settings.view",
    sections: [
      // Không có Tổng quan (như website chính): màn chính của nhánh mở thẳng Trang website.
      { value: "pages", label: "Trang website", description: `Trang chủ ${config.path} và các trang con`, icon: PanelsTopLeft, href: branchAdminHref(config, "pages"), permission: "settings.view", matchesChildRoutes: true, subPages: [
        { href: branchAdminHref(config) }, { href: branchPagesListHref(config) }, { href: `/admin/pages?from=${config.id}` }, { href: `/admin/pages?site=${config.id}`, label: "Trang mới" },
      ] },
      ...(config.hasProducts ? [{ value: "products", label: `Sản phẩm ${config.shortName}`, description: `Sản phẩm và danh mục trên ${products}`, icon: Package, href: branchProductsAdminHref(config), permission: "equipment.view", matchesChildRoutes: true, subPages: [{ href: `/admin/equipment?from=${config.id}` }, { href: `/admin/equipment?site=${config.id}&tab=groups` }] } satisfies BranchSection] : []),
      { value: "appearance", label: "Giao diện & điều hướng", description: "Logo, header, chân trang và menu riêng", icon: PanelTop, href: branchAdminHref(config, "appearance"), permission: "settings.view" },
      { value: "settings", label: "Cài đặt website", description: `SEO và xuất bản trang chủ ${config.path}`, icon: Settings2, href: branchAdminHref(config, "settings"), permission: "settings.view", subPages: [{ href: branchSeoAdminHref(config), label: `SEO ${config.shortName}` }] },
    ],
  };
}

/** Mọi website nhánh đang biết (dựng lại mỗi lần gọi, vì CMS tạo thêm nhánh được). */
export function branchSiteNavigationList(): BranchSite[] { return listBranchSites().map(branchSiteNavigation); }

/** Thư mục của nhánh trên thanh bên. */
export const branchFolderId = (id: BranchSiteId) => `branch-${id}`;

function branchSiteFolder(site: BranchSite): NavigationFolder {
  return { id: branchFolderId(site.id), label: site.label, hint: site.path, icon: site.icon, items: site.sections.map((section): NavigationItem => ({ href: section.href, label: section.label, icon: section.icon, permission: section.permission, matchesChildRoutes: section.matchesChildRoutes, subPages: section.subPages })) };
}

/**
 * Dựng lại thư mục các website nhánh theo danh sách nhánh đang biết (kể cả nhánh vừa tạo ở CMS) và áp trạng thái (CMS › Website nhánh):
 * nhánh đã xóa biến khỏi thanh bên của mọi người (nút “+” vẫn còn để tạo lại), nhánh đang tắt vẫn quản lý được nhưng có nhãn “Tắt”.
 */
export function applyBranchSiteStatuses(groups: NavigationGroup[], statuses: Partial<Record<string, BranchSiteStatus>> | null | undefined): NavigationGroup[] {
  return groups.map((group) => group.id !== "branch-sites" ? group : {
    ...group,
    items: branchSiteNavigationList().flatMap((site) => {
      const status = branchSiteStatusOf(statuses, site.id);
      if (status === "deleted") return [];
      const folder = branchSiteFolder(site);
      return [status === "disabled" ? { ...folder, badge: "Tắt" } : folder];
    }),
  });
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
  // Thứ tự theo công việc của người vận hành: theo dõi → nội dung và cấu hình website iOrder.vn (kể cả các website nhánh dưới nó)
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
    // Ngang cấp với Website iOrder.vn để tách rõ website chính và các website nhánh (iOrder EV /ev…): mỗi nhánh một thư mục.
    // Màn thêm/quản lý nhánh là nút “+” cạnh tên nhóm (ít dùng, không cần một dòng riêng).
    id: "branch-sites",
    label: "Website nhánh",
    icon: FolderTree,
    // Nhánh có sẵn trong mã; thanh bên dựng lại theo danh sách mới nhất (kể cả nhánh tạo ở CMS) bằng applyBranchSiteStatuses.
    items: builtInBranchSites.map((site) => branchSiteFolder(branchSiteNavigation(site))),
    action: { href: "/admin/branch-sites", label: "Website nhánh", actionLabel: "Thêm hoặc quản lý website nhánh", icon: Plus, permission: "settings.view" },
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

/** Màn con (subPages) đang mở của mục, khớp cụ thể nhất: để thanh vị trí ghi "Sản phẩm › Thiết bị", "iOrder EV › Trang website". */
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
