import { z } from "zod";

import { expectedVersionSchema } from "../shared/content-version";
import { fixedWebsitePages } from "../pages/pages.contract";
import { legacyPaths } from "../shared/legacy-paths";
import { branchOfEquipmentSlug, branchOfPageSlug, branchProductsPath, branchSiteIdPattern, builtInBranchSites, listBranchSites, reservedBranchPathSegments, type BranchSiteConfig, type BranchSiteId, type CustomBranchSiteInput } from "../shared/branch-site-paths";

export type { BranchSiteId };

/**
 * Website nhánh (website con nằm dưới một đường dẫn của iOrder.vn, ví dụ iOrder EV ở /ev). Khuôn chung ở `shared/branch-site-paths.ts`;
 * danh sách nhánh tạo ở CMS và trạng thái bật/tắt/đã xóa của mọi nhánh là dữ liệu do người vận hành đổi ở CMS › Website nhánh
 * (`site_settings.branch_sites`: { <mã>: { status, changedAt, site? } }, `site` chỉ có ở nhánh tạo ở CMS). Không import DB: website và CMS dùng chung.
 */
/** Dạng mã nhánh ở đường dẫn API/CMS (nhánh có thật hay không do service kiểm). */
export const branchSiteIdSchema = z.string().regex(branchSiteIdPattern);

/** Đường dẫn cố định của nhánh dựng bằng route riêng (trang chủ, danh sách sản phẩm), ngoài đường dẫn của từng trang/sản phẩm. */
export function branchSitePublicPaths(site: BranchSiteConfig) {
  return site.hasProducts ? [site.path, branchProductsPath(site)] : [site.path];
}

/**
 * - `active`: đang chạy, khách xem được.
 * - `disabled`: tạm tắt; dữ liệu giữ nguyên, website chuyển khách về trang chủ (307), bỏ khỏi sitemap và danh sách nội dung công khai; bật lại là chạy như cũ.
 * - `deleted`: đã xóa hẳn nội dung; URL cũ chuyển 301 về trang chủ, nhánh biến khỏi thanh bên CMS; tạo lại thì thành nhánh trống.
 *   Nhánh tạo ở CMS đã xóa có thể gỡ hẳn khỏi danh sách (`removedAt`), khi đó không tạo lại được nữa.
 */
export const branchSiteStatuses = ["active", "disabled", "deleted"] as const;
export const branchSiteStatusSchema = z.enum(branchSiteStatuses);
export type BranchSiteStatus = z.infer<typeof branchSiteStatusSchema>;

export const branchSiteStatusLabels: Record<BranchSiteStatus, string> = { active: "Đang bật", disabled: "Đang tắt", deleted: "Đã xóa" };

/** Phần người vận hành nhập khi tạo nhánh (tên, tên ngắn, có sản phẩm); mã nằm ở khóa của bản ghi. */
export const customBranchSiteSchema = z.object({
  name: z.string().trim().min(2).max(80),
  shortName: z.string().trim().min(1).max(30),
  hasProducts: z.boolean(),
  createdAt: z.iso.datetime({ offset: true }),
}).strict();

const branchSiteStateSchema = z.object({
  status: branchSiteStatusSchema,
  changedAt: z.iso.datetime({ offset: true }).nullable(),
  site: customBranchSiteSchema.optional(),
  /** Nhánh đã xóa được gỡ khỏi danh sách ở CMS › Website nhánh (chỉ nhánh tạo ở CMS). Bản ghi vẫn giữ để mã không bị dùng lại khi URL cũ còn chuyển hướng. */
  removedAt: z.iso.datetime({ offset: true }).optional(),
}).strict();
export type BranchSiteState = z.infer<typeof branchSiteStateSchema>;

export const branchSiteStatesSchema = z.record(branchSiteIdSchema, branchSiteStateSchema);
export type BranchSiteStates = Record<BranchSiteId, BranchSiteState>;

const activeState: BranchSiteState = { status: "active", changedAt: null };

/** Bản ghi đã lưu đọc từng dòng: dòng hỏng bị bỏ (không làm hỏng các nhánh khác). */
export function readStoredBranchSiteStates(value: unknown): Record<string, BranchSiteState> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const stored: Record<string, BranchSiteState> = {};
  for (const [id, entry] of Object.entries(value)) {
    const parsed = branchSiteStateSchema.safeParse(entry);
    if (branchSiteIdPattern.test(id) && parsed.success) stored[id] = parsed.data;
  }
  return stored;
}

/** Các nhánh tạo ở CMS trong bản ghi đã lưu (để nạp bằng `setBranchSites`). */
export function readCustomBranchSites(value: unknown): CustomBranchSiteInput[] {
  return Object.entries(readStoredBranchSiteStates(value)).flatMap(([id, state]) => state.site ? [{ id, name: state.site.name, shortName: state.site.shortName, hasProducts: state.site.hasProducts }] : []);
}

/**
 * Trạng thái của mọi nhánh đang biết (gọi sau khi đã nạp danh sách nhánh); nhánh chưa có dòng nào (hoặc dữ liệu hỏng) coi là đang bật, để website
 * không tự tắt vì lỗi dữ liệu.
 */
export function readBranchSiteStates(value: unknown): BranchSiteStates {
  const stored = readStoredBranchSiteStates(value);
  return Object.fromEntries(listBranchSites().map((site) => [site.id, stored[site.id] ?? activeState])) as BranchSiteStates;
}

/** Chỉ trạng thái (gọn, đi trong gói nội dung công khai của website và layout CMS). */
export type BranchSiteStatusMap = Record<BranchSiteId, BranchSiteStatus>;

export function branchSiteStatusMap(states: BranchSiteStates): BranchSiteStatusMap {
  return Object.fromEntries(Object.entries(states).map(([id, state]) => [id, state.status])) as BranchSiteStatusMap;
}

/** Danh sách nhánh và trạng thái gửi cho website và thanh bên CMS: `custom` để nạp lại khuôn (`setBranchSites`). */
export const branchSiteRegistrySchema = z.object({
  custom: z.array(z.object({ id: branchSiteIdSchema, name: z.string(), shortName: z.string(), hasProducts: z.boolean() })),
  statuses: z.record(z.string(), branchSiteStatusSchema),
});
export type BranchSiteRegistry = z.infer<typeof branchSiteRegistrySchema>;

/** Trạng thái một nhánh từ bản đồ có thể thiếu (Backend cũ chưa trả): thiếu thì đang bật. */
export function branchSiteStatusOf(statuses: Partial<Record<string, BranchSiteStatus>> | null | undefined, id: BranchSiteId): BranchSiteStatus {
  return statuses?.[id] ?? "active";
}

function isInactive(site: BranchSiteConfig | undefined, statuses: Partial<Record<string, BranchSiteStatus>> | null | undefined) {
  return Boolean(site) && branchSiteStatusOf(statuses, site!.id as BranchSiteId) !== "active";
}

/** Bỏ trang thuộc nhánh đang tắt/đã xóa khỏi danh sách công khai (sitemap, llms.txt, danh sách nội dung). */
export function withoutInactiveBranchPages<T extends { slug: string }>(items: T[], statuses: Partial<Record<string, BranchSiteStatus>> | null | undefined): T[] {
  return items.filter((item) => !isInactive(branchOfPageSlug(item.slug), statuses));
}

/** Bỏ thiết bị thuộc nhánh đang tắt/đã xóa khỏi danh sách công khai. */
export function withoutInactiveBranchEquipment<T extends { slug: string }>(items: T[], statuses: Partial<Record<string, BranchSiteStatus>> | null | undefined): T[] {
  return items.filter((item) => !isInactive(branchOfEquipmentSlug(item.slug), statuses));
}

/** Trang (theo slug) thuộc một nhánh đang tắt/đã xóa. */
export function isInactiveBranchPage(slug: string, statuses: Partial<Record<string, BranchSiteStatus>> | null | undefined) {
  return isInactive(branchOfPageSlug(slug), statuses);
}

// Bật/tắt từ CMS. Tạo lại nhánh đã xóa cũng là `active` (nhánh trống). Xóa hẳn là yêu cầu riêng (DELETE) vì cần xác nhận.
export const branchSiteStatusRequestSchema = z.object({
  status: z.enum(["active", "disabled"]),
  expectedVersion: expectedVersionSchema,
}).strict();

// Tạo nhánh mới ở CMS: mã (cũng là đường dẫn /<mã> và tiền tố slug <mã>-), tên, tên ngắn trên nhãn CMS, có danh mục sản phẩm hay không.
export const branchSiteCreateRequestSchema = z.object({
  id: z.string().trim().toLowerCase().pipe(branchSiteIdSchema),
  name: z.string().trim().min(2).max(80),
  shortName: z.string().trim().max(30).optional(),
  hasProducts: z.boolean().default(false),
  expectedVersion: expectedVersionSchema,
}).strict();
export type BranchSiteCreateRequest = z.input<typeof branchSiteCreateRequestSchema>;

// Xóa hẳn: phải gửi lại đúng mã nhánh (chống gọi nhầm), và nhánh phải đang tắt trước. Gửi cho nhánh đã xóa thì gỡ nhánh khỏi danh sách.
export const branchSiteDeleteRequestSchema = z.object({
  confirm: z.string(),
  expectedVersion: expectedVersionSchema,
  /** `content` (mặc định): xóa hẳn nội dung nhánh đang tắt. `list`: gỡ nhánh đã xóa khỏi danh sách. */
  mode: z.enum(["content", "list"]).default("content"),
}).strict();

const countSchema = z.object({ total: z.number().int().nonnegative(), published: z.number().int().nonnegative() });

export const branchSiteSummarySchema = z.object({
  id: branchSiteIdSchema,
  name: z.string(),
  path: z.string(),
  hasProducts: z.boolean(),
  /** Có sẵn trong mã (iOrder EV) hay tạo ở CMS. */
  builtIn: z.boolean(),
  status: branchSiteStatusSchema,
  changedAt: z.string().nullable(),
  pages: countSchema,
  products: countSchema,
  groups: z.number().int().nonnegative(),
  menuItems: z.number().int().nonnegative(),
  /** Lần sửa gần nhất trong nội dung của nhánh (trang, sản phẩm, menu, khung). */
  updatedAt: z.string().nullable(),
});
export type BranchSiteSummary = z.infer<typeof branchSiteSummarySchema>;

export const branchSitesResponseSchema = z.object({
  sites: z.array(branchSiteSummarySchema),
  version: expectedVersionSchema,
  /** Lần sao lưu thành công gần nhất (để nhắc trước khi xóa hẳn). */
  lastBackupAt: z.string().nullable(),
  /** Mã của nhánh đã xóa và đã gỡ khỏi danh sách: không còn thẻ nhưng mã vẫn không dùng lại được. */
  removedIds: z.array(z.string()).default([]),
});
export type BranchSitesResponse = z.infer<typeof branchSitesResponseSchema>;

export const branchSiteDeleteResultSchema = z.object({
  pages: z.number().int().nonnegative(),
  products: z.number().int().nonnegative(),
  groups: z.number().int().nonnegative(),
  menuItems: z.number().int().nonnegative(),
  redirects: z.number().int().nonnegative(),
  links: z.number().int().nonnegative(),
});
export type BranchSiteDeleteResult = z.infer<typeof branchSiteDeleteResultSchema>;

const firstSegment = (path: string) => path.split("/").filter(Boolean)[0] ?? "";

/** Lý do mã nhánh mới không dùng được vì trùng phần có sẵn của website (không cần DB); null là dùng được. */
export function reservedBranchPathProblem(id: string): string | null {
  if (builtInBranchSites.some((site) => site.id === id || firstSegment(site.path) === id)) return `Đường dẫn /${id} đã là website nhánh có sẵn.`;
  if ((reservedBranchPathSegments as readonly string[]).includes(id)) return `Đường dẫn /${id} đã là một trang của website.`;
  if (fixedWebsitePages.some((page) => firstSegment(page.publicPath) === id)) return `Đường dẫn /${id} đã là một trang hệ thống của website.`;
  if (legacyPaths.some(([legacy]) => firstSegment(legacy) === id)) return `Đường dẫn /${id} đang tự chuyển về một trang của website.`;
  return null;
}
