import type { NavigationItems, NavigationLocation, NavigationTarget } from "@iorder/shared/server/navigation/navigation.contract";
import { safeLinkSchema } from "@iorder/shared/server/shared/url.contract";

// Thao tác trên cây menu (mảng phẳng, mục cha đứng trước mục con) và các cảnh báo của từng mục.
export type NavigationItem = NavigationItems[number];

export function descendants(items: NavigationItems, key: string) {
  const result = new Set([key]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const item of items) {
      if (item.parentKey && result.has(item.parentKey) && !result.has(item.key)) {
        result.add(item.key);
        changed = true;
      }
    }
  }
  return result;
}

function ancestors(items: NavigationItems, item: NavigationItem) {
  const byKey = new Map(items.map((entry) => [entry.key, entry]));
  const result: NavigationItem[] = [];
  let current = item.parentKey ? byKey.get(item.parentKey) : undefined;
  while (current && !result.includes(current)) {
    result.push(current);
    current = current.parentKey ? byKey.get(current.parentKey) : undefined;
  }
  return result;
}

export const depthOf = (items: NavigationItems, item: NavigationItem) => ancestors(items, item).length;

export function siblingIndexes(items: NavigationItems, parentKey: string | null) {
  return items.flatMap((item, index) => item.parentKey === parentKey ? [index] : []);
}

function rangeEnd(items: NavigationItems, index: number) {
  const keys = descendants(items, items[index].key);
  let end = index + 1;
  while (end < items.length && keys.has(items[end].key)) end += 1;
  return end;
}

export function moveSibling(items: NavigationItems, index: number, direction: -1 | 1) {
  const siblings = siblingIndexes(items, items[index].parentKey);
  const siblingIndex = siblings[siblings.indexOf(index) + direction];
  if (siblingIndex === undefined) return items;

  const firstIndex = Math.min(index, siblingIndex);
  const secondIndex = Math.max(index, siblingIndex);
  const firstEnd = rangeEnd(items, firstIndex);
  const secondEnd = rangeEnd(items, secondIndex);
  return [
    ...items.slice(0, firstIndex),
    ...items.slice(secondIndex, secondEnd),
    ...items.slice(firstEnd, secondIndex),
    ...items.slice(firstIndex, firstEnd),
    ...items.slice(secondEnd),
  ];
}

function cutBranch(items: NavigationItems, index: number, parentKey: string | null) {
  const end = rangeEnd(items, index);
  const branch = items.slice(index, end).map((entry, position) => position === 0 ? { ...entry, parentKey } : entry);
  return { branch, rest: [...items.slice(0, index), ...items.slice(end)] };
}

/** Kéo thả: đưa cả nhánh (mục và mục con) tới trước/sau mục đích, cùng cấp với mục đích đó. */
export function moveBranch(items: NavigationItems, from: number, target: number, position: "before" | "after") {
  if (descendants(items, items[from].key).has(items[target].key)) return items;
  const { branch, rest } = cutBranch(items, from, items[target].parentKey);
  const targetIndex = rest.findIndex((item) => item.key === items[target].key);
  const insertAt = position === "before" ? targetIndex : rangeEnd(rest, targetIndex);
  return [...rest.slice(0, insertAt), ...branch, ...rest.slice(insertAt)];
}

/** Đổi mục cha: cả nhánh chuyển tới cuối danh sách con của mục cha mới (null = ra cấp 1, nằm cuối menu). */
export function setParent(items: NavigationItems, key: string, parentKey: string | null) {
  const index = items.findIndex((item) => item.key === key);
  if (index < 0 || items[index].parentKey === parentKey || (parentKey && descendants(items, key).has(parentKey))) return items;
  const { branch, rest } = cutBranch(items, index, parentKey);
  const parentIndex = parentKey ? rest.findIndex((item) => item.key === parentKey) : -1;
  if (parentKey && parentIndex < 0) return items;
  const insertAt = parentKey ? rangeEnd(rest, parentIndex) : rest.length;
  return [...rest.slice(0, insertAt), ...branch, ...rest.slice(insertAt)];
}

export function insertItem(items: NavigationItems, entry: NavigationItem) {
  const parentIndex = entry.parentKey ? items.findIndex((item) => item.key === entry.parentKey) : -1;
  if (parentIndex < 0) return [...items, { ...entry, parentKey: null }];
  const insertAt = rangeEnd(items, parentIndex);
  return [...items.slice(0, insertAt), entry, ...items.slice(insertAt)];
}

export function indentItem(items: NavigationItems, index: number) {
  const siblings = siblingIndexes(items, items[index].parentKey);
  const previous = siblings[siblings.indexOf(index) - 1];
  if (previous === undefined) return items;
  return items.map((item, position) => position === index ? { ...item, parentKey: items[previous].key } : item);
}

export function outdentItem(items: NavigationItems, index: number) {
  const parent = items.find((entry) => entry.key === items[index].parentKey);
  if (!parent) return items;
  const { branch, rest } = cutBranch(items, index, parent.parentKey);
  const insertAt = rangeEnd(rest, rest.findIndex((entry) => entry.key === parent.key));
  return [...rest.slice(0, insertAt), ...branch, ...rest.slice(insertAt)];
}

export type NavigationProblem = { field: "label" | "url" | "target"; message: string };

/** Thiếu thông tin hoặc đường dẫn sai: chưa lưu được. */
export function itemProblem(item: NavigationItem): NavigationProblem | null {
  if (!item.label.trim()) return { field: "label", message: "Nhập tên menu." };
  if (item.linkType !== "custom") return item.contentId ? null : { field: "target", message: "Chọn trang đích." };
  if (!item.url.trim()) return { field: "url", message: "Nhập đường dẫn." };
  return safeLinkSchema.safeParse(item.url).success ? null : { field: "url", message: "Đường dẫn không hợp lệ. Dùng dạng /lien-he hoặc https://…" };
}

/** Mục đang bật nhưng khách không thấy trên website, kèm lý do. Theo đúng cách website dựng đầu trang và chân trang. */
export function hiddenReason(items: NavigationItems, item: NavigationItem, location: NavigationLocation, targets: NavigationTarget[]): string | null {
  if (!item.isEnabled) return null;
  if (item.linkType !== "custom" && item.contentId && !targets.some((target) => target.id === item.contentId && target.linkType === item.linkType)) return "Trang đích chưa xuất bản";
  if (location === "header_cta") {
    if (item.parentKey) return "Nút tư vấn không có menu con";
    const shown = items.filter((entry) => !entry.parentKey && entry.isEnabled).slice(0, 2);
    return shown.some((entry) => entry.key === item.key) ? null : "Website chỉ hiện 2 nút đầu";
  }
  return ancestors(items, item).some((parent) => !parent.isEnabled) ? "Menu cha đang ẩn" : null;
}

/** So với bản đã lưu: mục mới thêm, mục đã sửa, hay chưa đổi. Chỉ đổi thứ tự thì không tính là sửa. */
export function changeState(item: NavigationItem, saved: NavigationItems): "new" | "edited" | null {
  const before = saved.find((entry) => entry.key === item.key);
  if (!before) return "new";
  const fields = ["parentKey", "label", "url", "linkType", "contentId", "target", "isEnabled"] as const;
  return fields.some((field) => before[field] !== item[field]) ? "edited" : null;
}
