import { Pin } from "lucide-react";

import { defaultSidebarPreferences, isDefaultSidebarPreferences, readSidebarPreferences, type SidebarPreferences } from "@iorder/shared/server/auth/cms-preferences.contract";

// Đường dẫn tương đối (không dùng "@/"): bài kiểm thử chạy từ thư mục gốc, nơi bí danh "@/" chưa được khai báo.
import { isNavigationFolder, type NavigationEntry, type NavigationGroup, type NavigationItem } from "./admin-navigation";

export { defaultSidebarPreferences, isDefaultSidebarPreferences, readSidebarPreferences, type SidebarPreferences };

/**
 * Tùy chỉnh thanh bên của từng tài khoản (lưu ở máy chủ, đi theo tài khoản): đổi thứ tự nhóm/mục, ẩn mục ít dùng, ghim mục hay dùng
 * lên nhóm “Đã ghim” ở đầu, hiện/ẩn đường dẫn website cạnh tên mục. Chỉ đổi cách hiện, không đổi quyền: mục không có quyền vẫn không
 * hiện, và mục của trang đang mở luôn hiện (kể cả khi đã ẩn) để không bị lạc. Thứ tự chỉ đổi trong cùng vùng chứa (nhóm, thư mục):
 * không kéo mục sang nhóm khác, để cấu trúc thanh bên vẫn giống hướng dẫn và giống người khác.
 */
export type SidebarGroup = { group: NavigationGroup; entries: NavigationEntry[] };

export const pinnedGroupId = "pinned";
/** Vùng chứa thứ tự các nhóm trong `order`; vùng khác là mã nhóm hoặc mã thư mục. */
export const groupsOrderKey = "groups";
/** Khóa cũ khi tùy chỉnh còn lưu theo trình duyệt: lần đầu mở CMS sau khi nâng cấp thì chuyển lên tài khoản rồi xóa. */
export const legacySidebarStorageKey = "iorder-cms-sidebar";

/** Khóa của một phần tử trong vùng chứa: thư mục theo mã, mục theo đường dẫn. */
export function entryKey(entry: NavigationEntry) {
  return isNavigationFolder(entry) ? entry.id : entry.href;
}

/** Xếp theo thứ tự đã lưu; phần tử chưa có trong thứ tự (mục mới thêm sau này) đứng sau, giữ thứ tự mặc định giữa chúng. */
export function applyOrder<T>(list: T[], keyOf: (item: T) => string, saved: string[] | undefined): T[] {
  if (!saved?.length) return list;
  const rank = new Map(saved.map((key, index) => [key, index]));
  return list
    .map((item, index) => ({ item, index, rank: rank.get(keyOf(item)) ?? Number.MAX_SAFE_INTEGER }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(({ item }) => item);
}

/** Cây theo thứ tự tự sắp (chưa ẩn/ghim): màn tùy chỉnh dùng để hiện đủ mọi mục đúng chỗ. */
export function orderNavigation(groups: SidebarGroup[], order: SidebarPreferences["order"]): SidebarGroup[] {
  const orderEntries = (entries: NavigationEntry[], containerId: string): NavigationEntry[] =>
    applyOrder(entries, entryKey, order[containerId]).map((entry) => isNavigationFolder(entry) ? { ...entry, items: orderEntries(entry.items, entry.id) } : entry);
  return applyOrder(groups, ({ group }) => group.id, order[groupsOrderKey]).map(({ group, entries }) => ({ group, entries: orderEntries(entries, group.id) }));
}

/**
 * Cây thanh bên sau khi áp tùy chỉnh: theo thứ tự tự sắp; mục đã ghim chuyển lên nhóm “Đã ghim” (đầu thanh bên, theo thứ tự ghim; mục
 * trong thư mục có đường dẫn như iOrder EV mang theo “/ev” để phân biệt với mục cùng tên); mục đã ẩn bị bỏ trừ `keepHref` (mục của
 * trang đang mở); thư mục và nhóm rỗng bị bỏ. Nhóm có nút cạnh tên (Website nhánh) vẫn giữ khi mọi mục đã ẩn.
 */
export function customizeNavigation(groups: SidebarGroup[], preferences: SidebarPreferences, keepHref?: string): SidebarGroup[] {
  const pinnedHrefs = new Set(preferences.pinned);
  const hidden = new Set(preferences.hidden);
  if (keepHref) hidden.delete(keepHref);
  const pinned = new Map<string, NavigationItem>();

  function strip(entries: NavigationEntry[], folderHint?: string): NavigationEntry[] {
    return entries.flatMap((entry): NavigationEntry[] => {
      if (isNavigationFolder(entry)) {
        const items = strip(entry.items, entry.hint ?? folderHint);
        return items.length ? [{ ...entry, items }] : [];
      }
      if (pinnedHrefs.has(entry.href)) {
        pinned.set(entry.href, folderHint && !entry.hint ? { ...entry, hint: folderHint } : entry);
        return [];
      }
      return hidden.has(entry.href) ? [] : [entry];
    });
  }

  const rest = orderNavigation(groups, preferences.order).map(({ group, entries }) => ({ group, entries: strip(entries) })).filter(({ group, entries }) => entries.length > 0 || group.action);
  const pinnedItems = preferences.pinned.flatMap((href) => pinned.get(href) ?? []);
  if (!pinnedItems.length) return rest;
  return [{ group: { id: pinnedGroupId, label: "Đã ghim", icon: Pin, items: pinnedItems }, entries: pinnedItems }, ...rest];
}
