// Khuôn chung của website nhánh (website con nằm dưới một đường dẫn của iOrder.vn, như iOrder EV ở /ev). Mỗi nhánh có: đường dẫn, tiền tố slug,
// khóa menu và khóa khung (tên, logo, liên hệ). Trang của nhánh là Trang CMS bình thường nhận ra theo slug: `<homeSlug>` là trang chủ,
// `<slugPrefix><phần còn lại>` là trang con (/<path>/<phần còn lại>); sản phẩm (nếu nhánh có) là Thiết bị có slug cùng tiền tố, ở
// /<path>/products/<phần còn lại>.
//
// Có hai loại nhánh: nhánh có sẵn trong mã (`builtInBranchSites`, hiện là iOrder EV với khóa dữ liệu riêng từ trước) và nhánh người vận hành tạo
// ở CMS › Website nhánh (lưu ở site_settings.branch_sites, mọi khóa suy ra từ mã nhánh: /<mã>, slug <mã>-…, menu <mã>_header/<mã>_footer).
// Danh sách đầy đủ nằm trong bộ nhớ của từng tiến trình (`setBranchSites`): Backend nạp từ DB, website và CMS nạp từ Backend mỗi lần tải dữ liệu.
// Không import zod: website và CMS dùng ở trình duyệt.

export type BranchSiteConfig = {
  id: string;
  /** Tên mặc định (trước khi người vận hành đặt tên thương hiệu ở CMS). */
  name: string;
  /** Tên ngắn trong nhãn CMS (Sản phẩm EV, Danh mục EV, Trang EV). */
  shortName: string;
  /** Đường dẫn gốc trên website, ví dụ /ev. */
  path: string;
  /** Slug trang chủ của nhánh (Trang CMS). */
  homeSlug: string;
  /** Tiền tố slug của trang con, sản phẩm và danh mục sản phẩm thuộc nhánh. */
  slugPrefix: string;
  /** Nhánh có danh mục sản phẩm riêng (/<path>/products) hay không. */
  hasProducts: boolean;
  /** Hai vị trí menu riêng của nhánh. */
  menus: { header: `${string}_header`; footer: `${string}_footer` };
  /** Khóa site_settings chứa khung của nhánh (tên, logo, nút header, liên hệ). */
  settingKey: string;
  /** Có sẵn trong mã (không tạo từ CMS). */
  builtIn: boolean;
};

export type BranchSite = BranchSiteConfig;
export type BranchSiteId = string;
export type BranchMenuLocation = BranchSiteConfig["menus"]["header" | "footer"];

/** Những gì người vận hành chọn khi tạo nhánh ở CMS; phần còn lại suy ra từ mã nhánh. */
export type CustomBranchSiteInput = { id: string; name: string; shortName: string; hasProducts: boolean };

export const builtInBranchSites: readonly BranchSiteConfig[] = [
  { id: "ev", name: "iOrder EV", shortName: "EV", path: "/ev", homeSlug: "ev", slugPrefix: "ev-", hasProducts: true, menus: { header: "ev_header", footer: "ev_footer" }, settingKey: "ev_site", builtIn: true },
];

/**
 * Mã nhánh tạo ở CMS: chữ thường không dấu và số, bắt đầu bằng chữ, 2–30 ký tự, không gạch ngang. Mã cũng là đường dẫn (/<mã>) và tiền tố slug
 * (<mã>-); không cho gạch ngang để tiền tố của hai nhánh không bao giờ lồng nhau (ev- và ev-x-).
 */
export const branchSiteIdPattern = /^[a-z][a-z0-9]{1,29}$/;
/** Dạng vị trí menu riêng của một nhánh (`<mã>_header`, `<mã>_footer`). */
export const branchMenuLocationPattern = /^[a-z][a-z0-9]{1,29}_(header|footer)$/;

/** Khung đầy đủ của một nhánh tạo ở CMS. */
export function customBranchSiteConfig(input: CustomBranchSiteInput): BranchSiteConfig {
  return {
    id: input.id,
    name: input.name,
    shortName: input.shortName,
    path: `/${input.id}`,
    homeSlug: input.id,
    slugPrefix: `${input.id}-`,
    hasProducts: input.hasProducts,
    menus: { header: `${input.id}_header` as const, footer: `${input.id}_footer` as const },
    settingKey: `branch_frame_${input.id}`,
    builtIn: false,
  };
}

let registry: readonly BranchSiteConfig[] = builtInBranchSites;

/**
 * Nạp danh sách nhánh tạo ở CMS (nhánh có sẵn luôn đứng đầu). Bỏ qua mã sai dạng hoặc trùng nhánh khác. Gọi lại mỗi khi đọc được danh sách mới
 * (Backend: sau khi đọc/ghi DB; website và CMS: sau mỗi lần tải dữ liệu chung).
 */
export function setBranchSites(custom: readonly CustomBranchSiteInput[]) {
  const sites = [...builtInBranchSites];
  for (const input of custom) {
    if (!branchSiteIdPattern.test(input.id) || sites.some((site) => site.id === input.id || site.homeSlug === input.id)) continue;
    sites.push(customBranchSiteConfig(input));
  }
  registry = sites;
}

/** Mọi nhánh đang biết (có sẵn và tạo ở CMS, kể cả nhánh đang tắt/đã xóa). */
export function listBranchSites(): readonly BranchSiteConfig[] {
  return registry;
}

/** Phần người vận hành nhập của các nhánh tạo ở CMS (để gửi cho website/CMS nạp lại bằng `setBranchSites`). */
export function customBranchSiteInputs(): CustomBranchSiteInput[] {
  return registry.filter((site) => !site.builtIn).map(({ id, name, shortName, hasProducts }) => ({ id, name, shortName, hasProducts }));
}

export function isBranchSiteId(value: unknown): value is BranchSiteId {
  return typeof value === "string" && registry.some((site) => site.id === value);
}

export function findBranchSite(id: string | null | undefined): BranchSite | undefined {
  return registry.find((site) => site.id === id);
}

/** Nhánh theo mã; mã không có thì báo lỗi (chỉ gọi với mã đã kiểm). */
export function branchSiteConfig(id: BranchSiteId): BranchSite {
  const site = findBranchSite(id);
  if (!site) throw new Error(`Không có website nhánh "${id}".`);
  return site;
}

/** Nhánh theo mã đọc từ tham số URL (`?site=ev`, `?from=ev`); giá trị khác trả undefined. */
export function branchSiteFromParam(raw: string | string[] | null | undefined): BranchSite | undefined {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return findBranchSite(value);
}

/** Vị trí menu riêng của mọi nhánh đang biết. */
export function branchMenuLocations(): BranchMenuLocation[] {
  return registry.flatMap((site) => [site.menus.header, site.menus.footer]);
}

/** Slug trang danh sách sản phẩm (Trang CMS tùy chọn cho tiêu đề/SEO và các khối dưới danh sách). */
export const branchProductsPageSlug = (site: BranchSiteConfig) => `${site.slugPrefix}products`;
export const branchProductsPath = (site: BranchSiteConfig) => `${site.path}/products`;

const hasPrefix = (slug: string, prefix: string) => slug.startsWith(prefix) && slug.length > prefix.length;

/** Nhánh sở hữu trang CMS (theo slug); trang website chính trả undefined. */
export function branchOfPageSlug(slug: string): BranchSite | undefined {
  return registry.find((site) => slug === site.homeSlug || hasPrefix(slug, site.slugPrefix));
}

/** Nhánh sở hữu thiết bị/danh mục thiết bị (theo slug). */
export function branchOfEquipmentSlug(slug: string): BranchSite | undefined {
  return registry.find((site) => site.hasProducts && hasPrefix(slug, site.slugPrefix));
}

/** Đường dẫn công khai của trang thuộc nhánh (`ev` → /ev, `ev-gioi-thieu` → /ev/gioi-thieu); trang khác trả null. */
export function branchPagePath(slug: string) {
  const site = branchOfPageSlug(slug);
  if (!site) return null;
  return slug === site.homeSlug ? site.path : `${site.path}/${slug.slice(site.slugPrefix.length)}`;
}

/** Slug trang CMS ứng với đoạn đường dẫn sau gốc của nhánh (`gioi-thieu` → `ev-gioi-thieu`). */
export function branchPageSlug(site: BranchSiteConfig, segment: string) {
  return `${site.slugPrefix}${segment}`;
}

/** Đường dẫn công khai của sản phẩm thuộc nhánh (`ev-tru-sac-60kw` → /ev/products/tru-sac-60kw); thiết bị khác trả null. */
export function branchEquipmentPath(slug: string) {
  const site = branchOfEquipmentSlug(slug);
  return site ? `${branchProductsPath(site)}/${slug.slice(site.slugPrefix.length)}` : null;
}

/** Mẫu SQL LIKE của slug trang con/sản phẩm/danh mục thuộc nhánh (tiền tố + ít nhất một ký tự). */
export function branchSlugLikePattern(site: BranchSiteConfig) {
  return `${site.slugPrefix.replace(/[\\%_]/g, (match) => `\\${match}`)}_%`;
}

/** Nhánh chứa một đường dẫn website (/ev hoặc /ev/…). */
export function branchOfPath(pathname: string): BranchSite | undefined {
  return registry.find((site) => pathname === site.path || pathname.startsWith(`${site.path}/`));
}

/** Nhánh và phần (đầu trang/chân trang) của một vị trí menu riêng của nhánh (`ev_header` → iOrder EV, header); menu website chính trả undefined. */
export function branchOfMenuLocation(location: string): { site: BranchSite; part: keyof BranchSiteConfig["menus"] } | undefined {
  for (const site of registry) {
    if (site.menus.header === location) return { site, part: "header" };
    if (site.menus.footer === location) return { site, part: "footer" };
  }
  return undefined;
}

/**
 * Đoạn đầu đường dẫn website không dùng được làm đường dẫn nhánh: route có sẵn của website, đường dẫn kỹ thuật, và route nội bộ mà website dùng
 * để vẽ trang nhánh (`branch-site`). Danh sách trang hệ thống và URL tiếng Việt cũ được thêm khi kiểm (xem branch-sites.repository).
 */
export const reservedBranchPathSegments = [
  "about", "admin", "api", "author", "branch-site", "cms-preview", "complaint-policy", "contact", "dang-nhap", "delivery-return-policy", "equipment",
  "feed", "llms", "login", "media", "news", "og", "online-support", "pages", "payment-policy", "pricing-policy", "privacy-policy", "products", "robots",
  "sitemap", "software", "solutions", "supply-conditions", "support", "terms-of-use", "indexnow", "manifest", "icon", "favicon", "apple-icon",
] as const;
