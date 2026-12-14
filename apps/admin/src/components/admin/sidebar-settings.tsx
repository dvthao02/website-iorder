"use client";

import { Eye, EyeOff, GripVertical, Pin, PinOff, RotateCcw } from "lucide-react";
import type { KeyboardEvent, ReactNode } from "react";

import { isNavigationFolder, type NavigationEntry, type NavigationItem } from "./admin-navigation";
import { defaultSidebarPreferences, entryKey, groupsOrderKey, isDefaultSidebarPreferences, orderNavigation, type SidebarPreferences } from "./sidebar-preferences";
import { useSidebarNavigation, useSidebarPreferences } from "./sidebar-preferences-provider";
import { AdminButton } from "./ui/admin-button";
import { useAdminToast } from "./ui/admin-feedback";
import { AdminHelpTip } from "./ui/admin-help-tip";
import { AdminSwitch } from "./ui/admin-switch";
import { reorder, useDragReorder } from "./ui/use-drag-reorder";

const without = (list: string[], href: string) => list.filter((item) => item !== href);
const itemsIn = (entries: NavigationEntry[]): NavigationItem[] => entries.flatMap((entry) => isNavigationFolder(entry) ? itemsIn(entry.items) : [entry]);

/**
 * Danh sách kéo thả một vùng chứa (các nhóm, mục trong nhóm, mục trong thư mục, mục đã ghim). Danh sách lồng nhau: lần kéo bắt đầu ở
 * dòng trong không lan ra dòng ngoài. Bàn phím: Alt + mũi tên lên/xuống trên tay nắm.
 */
function SortableList<T>({ className, items, keyOf, labelOf, onReorder, renderItem }: {
  className?: string;
  items: T[];
  keyOf: (item: T) => string;
  labelOf: (item: T) => string;
  onReorder: (keys: string[]) => void;
  renderItem: (item: T, handle: ReactNode) => ReactNode;
}) {
  const keys = items.map(keyOf);
  const commit = (from: number, target: number, position: "before" | "after") => onReorder(reorder(keys, from, target, position));
  const drag = useDragReorder({ touch: true, onDrop: commit });
  function onHandleKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
    event.preventDefault();
    const target = index + (event.key === "ArrowUp" ? -1 : 1);
    if (target < 0 || target >= items.length) return;
    commit(index, target, event.key === "ArrowUp" ? "before" : "after");
  }
  return <ul className={className}>
    {items.map((item, index) => {
      const props = drag.itemProps(index);
      const handle = <button aria-label={`Sắp xếp ${labelOf(item)}`} className="admin-drag-handle admin-sidebar-settings__handle" {...drag.handleProps(index)} onKeyDown={(event) => onHandleKey(event, index)} title="Kéo để đổi vị trí; bàn phím dùng Alt + phím lên/xuống" type="button"><GripVertical aria-hidden="true" size={14} /></button>;
      return <li key={keys[index]} {...props} onDragStart={(event) => { props.onDragStart(event); event.stopPropagation(); }}>{renderItem(item, handle)}</li>;
    })}
  </ul>;
}

/**
 * Giao diện CMS › Thanh bên: kéo thả để đổi thứ tự nhóm và mục, ẩn mục ít dùng, ghim mục hay dùng lên đầu. Lưu theo tài khoản (mọi máy
 * đăng nhập đều thấy như nhau), áp dụng ngay. Chỉ liệt kê mục người này có quyền mở. Ghim một mục đang ẩn thì mục đó hiện lại.
 */
export function SidebarSettings() {
  const groups = useSidebarNavigation();
  const { preferences, save } = useSidebarPreferences();
  const { show: showToast } = useAdminToast();
  const ordered = orderNavigation(groups, preferences.order);
  const allItems = ordered.flatMap(({ entries }) => itemsIn(entries));
  const itemByHref = new Map(allItems.map((item) => [item.href, item]));
  const hidden = new Set(preferences.hidden);
  const pinned = new Set(preferences.pinned);
  const pinnedItems = preferences.pinned.flatMap((href) => itemByHref.get(href) ?? []);
  const shownCount = allItems.filter((item) => pinned.has(item.href) || !hidden.has(item.href)).length;

  const update = (change: (current: SidebarPreferences) => SidebarPreferences) => save(change(preferences));
  const setOrder = (containerId: string) => (keys: string[]) => update((current) => ({ ...current, order: { ...current.order, [containerId]: keys } }));
  function setVisible(hrefs: string[], visible: boolean) {
    update((current) => ({
      ...current,
      hidden: visible ? current.hidden.filter((href) => !hrefs.includes(href)) : [...new Set([...current.hidden, ...hrefs])],
      pinned: visible ? current.pinned : current.pinned.filter((href) => !hrefs.includes(href)),
    }));
  }
  function togglePin(href: string) {
    update((current) => current.pinned.includes(href)
      ? { ...current, pinned: without(current.pinned, href) }
      : { ...current, pinned: [...current.pinned, href], hidden: without(current.hidden, href) });
  }

  function renderItem(item: NavigationItem, handle: ReactNode) {
    const isPinned = pinned.has(item.href);
    const isShown = isPinned || !hidden.has(item.href);
    const Icon = item.icon;
    return <div className={isShown ? "admin-sidebar-settings__item" : "admin-sidebar-settings__item admin-sidebar-settings__item--hidden"}>
      {handle}
      <span aria-hidden="true" className="admin-sidebar-settings__icon"><Icon size={16} /></span>
      <span className="admin-sidebar-settings__label">{item.label}{item.hint ? <small>{item.hint}</small> : null}{isPinned ? <em>Đã ghim</em> : null}</span>
      <button aria-label={isPinned ? `Bỏ ghim ${item.label}` : `Ghim ${item.label} lên đầu thanh bên`} aria-pressed={isPinned} className="admin-sidebar-settings__action admin-sidebar-settings__action--pin" onClick={() => togglePin(item.href)} title={isPinned ? "Bỏ ghim" : "Ghim lên đầu thanh bên"} type="button">{isPinned ? <PinOff aria-hidden="true" size={15} /> : <Pin aria-hidden="true" size={15} />}</button>
      <button aria-label={isShown ? `Ẩn ${item.label}` : `Hiện ${item.label}`} aria-pressed={!isShown} className="admin-sidebar-settings__action" disabled={isPinned} onClick={() => setVisible([item.href], !isShown)} title={isPinned ? "Mục đã ghim luôn hiện" : isShown ? "Ẩn khỏi thanh bên" : "Hiện lại trên thanh bên"} type="button">{isShown ? <Eye aria-hidden="true" size={15} /> : <EyeOff aria-hidden="true" size={15} />}</button>
    </div>;
  }

  function renderEntries(entries: NavigationEntry[], containerId: string) {
    return <SortableList items={entries} keyOf={entryKey} labelOf={(entry) => entry.label} onReorder={setOrder(containerId)} renderItem={(entry, handle) => {
      if (!isNavigationFolder(entry)) return renderItem(entry, handle);
      const FolderIcon = entry.icon;
      return <div className="admin-sidebar-settings__folder">
        <div className="admin-sidebar-settings__folder-name">{handle}<FolderIcon aria-hidden="true" size={15} /><span>{entry.label}</span>{entry.hint ? <small>{entry.hint}</small> : null}</div>
        <SortableList className="admin-sidebar-settings__folder-items" items={entry.items} keyOf={entryKey} labelOf={(child) => child.label} onReorder={setOrder(entry.id)} renderItem={(child, childHandle) => isNavigationFolder(child) ? null : renderItem(child, childHandle)} />
      </div>;
    }} />;
  }

  return <section aria-labelledby="cms-sidebar-settings-title" className="admin-appearance__group admin-sidebar-settings" id="sidebar">
    <header>
      <div className="admin-label-row"><h3 id="cms-sidebar-settings-title">Thanh bên</h3><AdminHelpTip label="Giải thích: Thanh bên">Kéo tay nắm để đổi thứ tự nhóm và mục (trong cùng nhóm hoặc thư mục). Ẩn mục bạn ít dùng, ghim mục hay dùng lên nhóm “Đã ghim” ở đầu thanh bên. Lưu theo tài khoản: đăng nhập máy khác vẫn thấy như vậy, người khác không bị ảnh hưởng. Không đổi quyền: mục ẩn vẫn mở được từ ô tìm kiếm hay liên kết, và khi đang mở trang của mục đó thì mục tạm hiện lại.</AdminHelpTip></div>
      <strong>{shownCount}/{allItems.length} mục đang hiện{preferences.pinned.length ? ` · ${preferences.pinned.length} ghim` : ""}</strong>
    </header>
    <div className="admin-sidebar-settings__layout">
      <SortableList className="admin-sidebar-settings__groups" items={ordered} keyOf={({ group }) => group.id} labelOf={({ group }) => `nhóm ${group.label}`} onReorder={setOrder(groupsOrderKey)} renderItem={({ group, entries }, handle) => {
        const hrefs = itemsIn(entries).map((item) => item.href);
        const allHidden = hrefs.every((href) => hidden.has(href) && !pinned.has(href));
        return <section className="admin-sidebar-settings__group">
          <header>
            {handle}
            <h4>{group.label}</h4>
            <button className="admin-sidebar-settings__group-toggle" onClick={() => setVisible(hrefs, allHidden)} type="button">{allHidden ? "Hiện cả nhóm" : "Ẩn cả nhóm"}</button>
          </header>
          {renderEntries(entries, group.id)}
        </section>;
      }} />
      <aside className="admin-sidebar-settings__side">
        <AdminSwitch checked={preferences.showHints} description="Chữ nhạt bên phải tên mục, ví dụ /news, /ev." label="Hiện đường dẫn website" onChange={(showHints) => update((current) => ({ ...current, showHints }))} />
        <section className="admin-sidebar-settings__pinned" aria-labelledby="cms-sidebar-pinned-title">
          <h4 id="cms-sidebar-pinned-title">Đã ghim</h4>
          {pinnedItems.length
            ? <SortableList items={pinnedItems} keyOf={(item) => item.href} labelOf={(item) => item.label} onReorder={(keys) => update((current) => ({ ...current, pinned: keys }))} renderItem={(item, handle) => renderItem(item, handle)} />
            : <p>Bấm biểu tượng ghim ở một mục để đưa mục đó lên đầu thanh bên.</p>}
        </section>
        <p className="admin-sidebar-settings__note">Thay đổi áp dụng ngay và lưu vào tài khoản của bạn.</p>
        <AdminButton disabled={isDefaultSidebarPreferences(preferences)} leadingIcon={<RotateCcw aria-hidden="true" size={15} />} onClick={() => { save(defaultSidebarPreferences); showToast("Đã khôi phục thanh bên mặc định.", "success"); }} size="sm" variant="secondary">Khôi phục mặc định</AdminButton>
      </aside>
    </div>
  </section>;
}
