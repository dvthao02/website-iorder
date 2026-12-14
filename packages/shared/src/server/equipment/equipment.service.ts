import type { BranchSiteId } from "../shared/branch-site-paths";
import { z } from "zod";
import { equipmentGroupInputSchema, equipmentInputSchema } from "./equipment.contract";
import { deleteArchivedEquipment, deleteEquipmentGroup, findEquipmentById, findEquipmentGroupVisibility, listEquipment, listEquipmentGroups, listEquipmentPage, saveEquipment, saveEquipmentGroup } from "./equipment.repository";
import { validateCoverMedia, validateSeoMedia } from "@iorder/shared/server/media/media.service";
import { mediaPath } from "@iorder/shared/server/media/storage";
import type { AdminListPage, AdminListQuery } from "@iorder/shared/server/shared/admin-list.contract";
import { changeEquipmentState } from "./equipment.repository";
import { contentStateRequestSchema, type ContentStateAction } from "../shared/content-version";

export async function changeAdminEquipmentState(id: string, action: ContentStateAction, userId: string, expectedVersion: number) {
  contentStateRequestSchema.parse({ action, expectedVersion });
  if (!z.string().uuid().safeParse(id).success) return undefined;
  return changeEquipmentState(id, action, userId, expectedVersion);
}

function pick<T extends Record<string, unknown>>(row: T, keys: string[]) {
  return Object.fromEntries(keys.map(key => [key, row[key]]));
}
export async function getEquipmentGroups() {
  return (await listEquipmentGroups()).map(row => ({ id: row.id, version: row.version, ...equipmentGroupInputSchema.parse(pick(row, Object.keys(equipmentGroupInputSchema.shape))) }));
}
export async function getEquipment(publicOnly = false) {
  // groupSlug: website iOrder EV lọc sản phẩm theo danh mục bằng slug nhóm (/ev/products?category=…); groupCoverMediaId: ảnh danh mục trên menu Sản phẩm EV.
  return (await listEquipment(publicOnly)).map(({ item, group, coverKey, coverAlt }) => ({ id: item.id, ...equipmentInputSchema.parse(pick(item, Object.keys(equipmentInputSchema.shape))), groupName: group.name, groupSlug: group.slug, groupCoverMediaId: group.coverMediaId, coverUrl: coverKey ? mediaPath(coverKey) : null, coverAlt, version: item.draftVersion, updatedAt: item.updatedAt }));
}
export async function getEquipmentPage(query: AdminListQuery & { groupId?: string; site?: BranchSiteId | "main"; status?: "draft" | "review" | "scheduled" | "published" | "archived" }): Promise<AdminListPage<Awaited<ReturnType<typeof getEquipment>>[number]>> {
  const result = await listEquipmentPage(query);
  return {
    ...result,
    items: result.items.map(({ item, group, coverKey, coverAlt }) => ({ id: item.id, ...equipmentInputSchema.parse(pick(item, Object.keys(equipmentInputSchema.shape))), groupName: group.name, groupSlug: group.slug, groupCoverMediaId: group.coverMediaId, coverUrl: coverKey ? mediaPath(coverKey) : null, coverAlt, version: item.draftVersion, updatedAt: item.updatedAt })),
  };
}
export async function getEquipmentById(id: string) {
  if (!z.string().uuid().safeParse(id).success) return undefined;
  const row = await findEquipmentById(id);
  return row ? { id: row.item.id, ...equipmentInputSchema.parse(pick(row.item, Object.keys(equipmentInputSchema.shape))), groupName: row.group.name, groupSlug: row.group.slug, groupCoverMediaId: row.group.coverMediaId, coverUrl: row.coverKey ? mediaPath(row.coverKey) : null, coverAlt: row.coverAlt, version: row.item.draftVersion, updatedAt: row.item.updatedAt } : undefined;
}
export async function getEquipmentGroupVisibility(id: string) {
  if (!z.string().uuid().safeParse(id).success) return undefined;
  return findEquipmentGroupVisibility(id);
}
export async function writeEquipment(kind: "groups" | "items", id: string | null, input: unknown, userId: string, changeNote?: string, expectedVersion?: number, options: { onlyIfHidden?: boolean } = {}) {
  // Nhóm dùng cột version riêng; thiết bị dùng draftVersion (xem saveEquipment).
  if (kind === "groups") {
    const values = equipmentGroupInputSchema.parse(input);
    await validateCoverMedia(values.coverMediaId);
    return saveEquipmentGroup(id, values, userId, undefined, { ...options, expectedVersion });
  }
  const values = equipmentInputSchema.parse(input);
  await validateSeoMedia(values.seo);
  await validateCoverMedia(values.coverMediaId);
  // Repository kiểm tra nhóm trong cùng transaction ghi, tránh race với soft-delete.
  return saveEquipment(id, values, userId, changeNote, expectedVersion);
}

export async function deleteArchivedAdminEquipment(id: string, userId: string, expectedVersion?: number) {
  if (!z.string().uuid().safeParse(id).success) return undefined;
  return deleteArchivedEquipment(id, userId, expectedVersion);
}

export async function deleteAdminEquipmentGroup(id: string, userId: string) {
  if (!z.string().uuid().safeParse(id).success) return undefined;
  return deleteEquipmentGroup(id, userId);
}
