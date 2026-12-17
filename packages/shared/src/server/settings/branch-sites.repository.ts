import { and, count, eq, inArray, isNull, like, max, or, sql } from "drizzle-orm";

import { getDb } from "@iorder/shared/db/client";
import { auditLogs, equipmentGroups, menuItems, menus, pages, redirects, salesEquipment, siteSettings } from "@iorder/shared/db/schema";
import { redirectMovedContent } from "../redirects/redirects.repository";
import { assertContentVersion, ContentVersionConflictError } from "../shared/content-version";
import { equipmentPublicPath, pagePublicPath } from "../shared/content-paths";
import { customBranchSiteConfig, branchSlugLikePattern, type BranchSiteConfig, type CustomBranchSiteInput } from "../shared/branch-site-paths";
import { branchSitePublicPaths, readStoredBranchSiteStates, reservedBranchPathProblem, type BranchSiteDeleteResult, type BranchSiteId, type BranchSiteState, type BranchSiteStatus } from "./branch-sites.contract";

export const branchSitesSettingKey = "branch_sites";
const description = "Trạng thái website nhánh (bật, tắt, đã xóa)";

/** Nhánh không ở trạng thái cho phép thao tác (ví dụ xóa khi chưa tắt). */
export class BranchSiteStateError extends Error {}
/** Mã/đường dẫn của nhánh mới đã được dùng (nhánh khác, route có sẵn, trang hoặc chuyển hướng đang có). */
export class BranchSitePathError extends Error {}

export async function findBranchSitesSetting() {
  const [row] = await getDb().select().from(siteSettings).where(eq(siteSettings.key, branchSitesSettingKey)).limit(1);
  return row;
}

type Transaction = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

// Đọc + khóa dòng trạng thái, kiểm phiên bản; trả bản ghi hiện tại (nhánh chưa có dòng coi là đang bật) để thao tác quyết định tiếp.
async function lockStates(tx: Transaction, expectedVersion: number) {
  const [before] = await tx.select().from(siteSettings).where(eq(siteSettings.key, branchSitesSettingKey)).for("update");
  assertContentVersion(before?.version ?? 0, expectedVersion);
  const states = readStoredBranchSiteStates(before?.value);
  const stateOf = (id: string): BranchSiteState => states[id] ?? { status: "active", changedAt: null };
  return { before, states, stateOf };
}

async function writeStates(tx: Transaction, before: { version: number } | undefined, value: unknown, userId: string) {
  const version = (before?.version ?? 0) + 1;
  const [after] = await tx.insert(siteSettings).values({ key: branchSitesSettingKey, value, description, updatedBy: userId, version })
    .onConflictDoUpdate({ target: siteSettings.key, set: { value, description, updatedBy: userId, version, updatedAt: new Date() }, setWhere: eq(siteSettings.version, version - 1) }).returning();
  if (!after) throw new ContentVersionConflictError();
  return after;
}

/** Bật/tắt một nhánh (kể cả tạo lại nhánh đã xóa thành nhánh trống). Nội dung không đổi. */
export function saveBranchSiteStatus(id: BranchSiteId, status: Extract<BranchSiteStatus, "active" | "disabled">, userId: string, expectedVersion: number) {
  return getDb().transaction(async (tx) => {
    const { before, states, stateOf } = await lockStates(tx, expectedVersion);
    const previous = stateOf(id).status;
    if (previous === "deleted" && status === "disabled") throw new BranchSiteStateError("Website nhánh đã xóa; hãy tạo lại trước.");
    if (stateOf(id).removedAt) throw new BranchSiteStateError("Website nhánh đã gỡ khỏi danh sách, không tạo lại được.");
    const value = { ...states, [id]: { ...stateOf(id), status, changedAt: new Date().toISOString() } };
    const after = await writeStates(tx, before, value, userId);
    const action = status === "disabled" ? "branch_site.disable" : previous === "deleted" ? "branch_site.recreate" : "branch_site.enable";
    await tx.insert(auditLogs).values({ userId, action, entityType: "site_setting", entityId: after.id, beforeData: { site: id, status: previous }, afterData: { site: id, status } });
    return { version: after.version };
  });
}

const pagesOf = (site: BranchSiteConfig) => and(isNull(pages.deletedAt), or(eq(pages.slug, site.homeSlug), like(pages.slug, branchSlugLikePattern(site))));
const equipmentOf = (site: BranchSiteConfig) => and(isNull(salesEquipment.deletedAt), like(salesEquipment.slug, branchSlugLikePattern(site)));
const groupsOf = (site: BranchSiteConfig) => and(isNull(equipmentGroups.deletedAt), like(equipmentGroups.slug, branchSlugLikePattern(site)));
const menuLocationsOf = (site: BranchSiteConfig) => [site.menus.header, site.menus.footer];
const publishedCount = (column: unknown) => sql<number>`(count(*) filter (where ${column} = 'published'))::int`;

/** Số trang, sản phẩm, danh mục, mục menu của nhánh và lần sửa gần nhất, cho thẻ ở CMS › Website nhánh. */
export async function countBranchSiteContent(site: BranchSiteConfig) {
  const db = getDb();
  const [[pageStats], [productStats], [groupStats], [menuStats], [setting]] = await Promise.all([
    db.select({ total: count(), published: publishedCount(pages.status), updatedAt: max(pages.updatedAt) }).from(pages).where(pagesOf(site)),
    db.select({ total: count(), published: publishedCount(salesEquipment.status), updatedAt: max(salesEquipment.updatedAt) }).from(salesEquipment).where(equipmentOf(site)),
    db.select({ total: count() }).from(equipmentGroups).where(groupsOf(site)),
    db.select({ total: count(), updatedAt: max(menuItems.updatedAt) }).from(menuItems).innerJoin(menus, eq(menus.id, menuItems.menuId)).where(inArray(menus.location, menuLocationsOf(site))),
    db.select({ updatedAt: siteSettings.updatedAt }).from(siteSettings).where(eq(siteSettings.key, site.settingKey)).limit(1),
  ]);
  const dates = [pageStats?.updatedAt, productStats?.updatedAt, menuStats?.updatedAt, setting?.updatedAt].filter((value): value is Date => value instanceof Date);
  const updatedAt = dates.length ? new Date(Math.max(...dates.map((value) => value.getTime()))) : null;
  return {
    pages: { total: pageStats?.total ?? 0, published: pageStats?.published ?? 0 },
    products: { total: productStats?.total ?? 0, published: productStats?.published ?? 0 },
    groups: groupStats?.total ?? 0,
    menuItems: menuStats?.total ?? 0,
    updatedAt,
  };
}

/**
 * Xóa hẳn một nhánh đang tắt, trong một transaction:
 * - Trang, sản phẩm và danh mục sản phẩm của nhánh vào thùng rác (đánh dấu đã xóa; dọn hẳn ở Tình trạng hệ thống › Dọn thùng rác).
 * - Mục menu riêng của nhánh và khung (thương hiệu, liên hệ) bị xóa.
 * - Mọi URL công khai của nhánh (trang chủ, trang, sản phẩm đã xuất bản) chuyển 301 về trang chủ iOrder.vn, liên kết nội bộ đang trỏ tới
 *   chúng được đổi sang trang chủ (như khi đổi đường dẫn nội dung) để không còn liên kết chết.
 * - Trạng thái nhánh thành `deleted`: nhánh biến khỏi thanh bên CMS của mọi người.
 */
export function deleteBranchSite(site: BranchSiteConfig, userId: string, expectedVersion: number): Promise<BranchSiteDeleteResult> {
  return getDb().transaction(async (tx) => {
    const { before, states, stateOf } = await lockStates(tx, expectedVersion);
    const id = site.id as BranchSiteId;
    if (stateOf(id).status !== "disabled") throw new BranchSiteStateError("Tắt website nhánh trước khi xóa hẳn.");
    const now = new Date();

    const pageRows = await tx.select({ id: pages.id, slug: pages.slug, status: pages.status }).from(pages).where(pagesOf(site)).for("update");
    const equipmentRows = await tx.select({ id: salesEquipment.id, slug: salesEquipment.slug, status: salesEquipment.status }).from(salesEquipment).where(equipmentOf(site)).for("update");
    if (pageRows.length) await tx.update(pages).set({ status: "archived", deletedAt: now, updatedAt: now }).where(inArray(pages.id, pageRows.map((row) => row.id)));
    if (equipmentRows.length) await tx.update(salesEquipment).set({ status: "archived", deletedAt: now, updatedAt: now }).where(inArray(salesEquipment.id, equipmentRows.map((row) => row.id)));

    // Danh mục của nhánh: chỉ xóa danh mục không còn thiết bị nào khác (thiết bị website chính lỡ xếp vào thì giữ danh mục).
    const groupRows = await tx.select({ id: equipmentGroups.id }).from(equipmentGroups).where(groupsOf(site)).for("update");
    const groupIds: string[] = [];
    for (const group of groupRows) {
      const [left] = await tx.select({ id: salesEquipment.id }).from(salesEquipment).where(and(eq(salesEquipment.groupId, group.id), isNull(salesEquipment.deletedAt))).limit(1);
      if (!left) groupIds.push(group.id);
    }
    if (groupIds.length) await tx.update(equipmentGroups).set({ deletedAt: now, updatedAt: now, isEnabled: false }).where(inArray(equipmentGroups.id, groupIds));

    // Menu riêng: xóa mục (giữ vị trí menu rỗng để nhánh tạo lại dùng tiếp), tăng phiên bản để tab đang sửa menu nhận 409.
    const menuRows = await tx.select({ id: menus.id }).from(menus).where(inArray(menus.location, menuLocationsOf(site)));
    const menuIds = menuRows.map((row) => row.id);
    const removedMenuItems = menuIds.length ? await tx.delete(menuItems).where(inArray(menuItems.menuId, menuIds)).returning({ id: menuItems.id }) : [];
    if (menuIds.length) await tx.update(menus).set({ version: sql`${menus.version} + 1`, updatedAt: now }).where(inArray(menus.id, menuIds));

    await tx.delete(siteSettings).where(eq(siteSettings.key, site.settingKey));

    // URL công khai cũ → trang chủ. Làm sau khi nội dung của nhánh đã vào thùng rác để không đổi liên kết bên trong chính nhánh.
    const paths = new Set<string>(branchSitePublicPaths(site));
    for (const row of pageRows) if (row.status === "published") paths.add(pagePublicPath(row.slug));
    for (const row of equipmentRows) if (row.status === "published") paths.add(equipmentPublicPath(row.slug));
    paths.delete("/");
    let links = 0;
    for (const path of paths) links += (await redirectMovedContent(tx, { from: path, to: "/" }, userId)).links;

    const result: BranchSiteDeleteResult = { pages: pageRows.length, products: equipmentRows.length, groups: groupIds.length, menuItems: removedMenuItems.length, redirects: paths.size, links };
    const after = await writeStates(tx, before, { ...states, [id]: { ...stateOf(id), status: "deleted", changedAt: now.toISOString() } }, userId);
    await tx.insert(auditLogs).values({
      userId, action: "branch_site.delete", entityType: "site_setting", entityId: after.id,
      beforeData: { site: site.id, status: "disabled", pages: pageRows.map((row) => row.slug), products: equipmentRows.map((row) => row.slug) },
      afterData: { site: site.id, status: "deleted", ...result },
    });
    return result;
  });
}

/**
 * Gỡ một nhánh tạo ở CMS đã xóa khỏi danh sách ở CMS › Website nhánh. Chỉ ghi dấu `removedAt`: bản ghi (và mã nhánh) vẫn giữ để URL cũ còn chuyển 301
 * về trang chủ và trang/sản phẩm trong thùng rác vẫn nhận ra thuộc nhánh nào. Nhánh có sẵn trong mã (iOrder EV) không gỡ được.
 */
export function removeDeletedBranchSite(site: BranchSiteConfig, userId: string, expectedVersion: number) {
  return getDb().transaction(async (tx) => {
    const { before, states, stateOf } = await lockStates(tx, expectedVersion);
    const id = site.id as BranchSiteId;
    if (site.builtIn) throw new BranchSiteStateError("Website nhánh có sẵn không gỡ khỏi danh sách được; hãy tạo lại nhánh trống nếu cần.");
    if (stateOf(id).status !== "deleted") throw new BranchSiteStateError("Chỉ gỡ được website nhánh đã xóa.");
    const removedAt = new Date().toISOString();
    const after = await writeStates(tx, before, { ...states, [id]: { ...stateOf(id), removedAt } }, userId);
    await tx.insert(auditLogs).values({ userId, action: "branch_site.remove", entityType: "site_setting", entityId: after.id, beforeData: { site: site.id, status: "deleted" }, afterData: { site: site.id, removedAt } });
    return { version: after.version };
  });
}

/**
 * Tạo website nhánh mới (trống, đang bật). Mã nhánh là đường dẫn /<mã> và tiền tố slug <mã>-, nên không được trùng: nhánh khác (kể cả đã xóa,
 * vì URL cũ của nó đang chuyển hướng), route có sẵn của website, trang/sản phẩm/danh mục đang có slug <mã> hoặc <mã>-…, chuyển hướng URL đang có
 * từ /<mã> hoặc /<mã>/…. Nội dung (trang, menu, khung) người vận hành tạo sau ở màn của nhánh.
 */
export function createBranchSite(input: CustomBranchSiteInput, userId: string, expectedVersion: number) {
  const site = customBranchSiteConfig(input);
  return getDb().transaction(async (tx) => {
    const { before, states } = await lockStates(tx, expectedVersion);
    if (states[site.id]?.removedAt) throw new BranchSitePathError(`Mã ${site.id} thuộc một website nhánh đã xóa trước đây (đường dẫn cũ vẫn đang chuyển hướng); chọn mã khác.`);
    if (states[site.id]) throw new BranchSitePathError(`Mã ${site.id} đã dùng cho một website nhánh khác (kể cả nhánh đã xóa).`);
    const reserved = reservedBranchPathProblem(site.id);
    if (reserved) throw new BranchSitePathError(reserved);
    const [[page], [product], [group], [redirect]] = await Promise.all([
      tx.select({ slug: pages.slug }).from(pages).where(pagesOf(site)).limit(1),
      tx.select({ slug: salesEquipment.slug }).from(salesEquipment).where(and(isNull(salesEquipment.deletedAt), or(eq(salesEquipment.slug, site.homeSlug), like(salesEquipment.slug, branchSlugLikePattern(site))))).limit(1),
      tx.select({ slug: equipmentGroups.slug }).from(equipmentGroups).where(groupsOf(site)).limit(1),
      tx.select({ sourcePath: redirects.sourcePath }).from(redirects).where(and(isNull(redirects.deletedAt), or(eq(redirects.sourcePath, site.path), like(redirects.sourcePath, `${site.path}/%`)))).limit(1),
    ]);
    if (page) throw new BranchSitePathError(`Trang có đường dẫn "${page.slug}" đang dùng tiền tố ${site.slugPrefix}; đổi đường dẫn trang đó hoặc chọn mã khác.`);
    if (product) throw new BranchSitePathError(`Thiết bị có đường dẫn "${product.slug}" đang dùng tiền tố ${site.slugPrefix}; chọn mã khác.`);
    if (group) throw new BranchSitePathError(`Nhóm thiết bị có đường dẫn "${group.slug}" đang dùng tiền tố ${site.slugPrefix}; chọn mã khác.`);
    if (redirect) throw new BranchSitePathError(`Đang có chuyển hướng URL từ ${redirect.sourcePath}; xóa chuyển hướng đó hoặc chọn mã khác.`);
    const now = new Date().toISOString();
    const entry: BranchSiteState = { status: "active", changedAt: now, site: { name: input.name, shortName: input.shortName, hasProducts: input.hasProducts, createdAt: now } };
    const after = await writeStates(tx, before, { ...states, [site.id]: entry }, userId);
    await tx.insert(auditLogs).values({ userId, action: "branch_site.create", entityType: "site_setting", entityId: after.id, beforeData: null, afterData: { site: site.id, path: site.path, ...entry.site } });
    return { version: after.version, value: after.value };
  });
}
