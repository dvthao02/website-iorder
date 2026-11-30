import { useEffect, useState, type RefObject } from "react";

import type { PageBlock } from "@iorder/shared/server/pages/pages.contract";

import { selectionFromItemId, type BuilderItemSelection } from "./builder-item-model";

// Phần "trình dựng ba vùng" của PageBlocksEditor tách khỏi component: chọn mục con theo lần bấm trên canvas, đưa con trỏ vào đúng trường,
// và lọc bảng thuộc tính về đúng mục con đang sửa. Chỉ làm việc với DOM của bảng thuộc tính nên không đổi dữ liệu trang.

export type BuilderSelectionRequest = { index: number; item?: string; field?: string; seq: number };
export type BuilderCanvasSelection = { section: number; item: BuilderItemSelection };

/** Khung cuộn gần nhất của `node` (vùng nội dung CMS); không có thì là cả trang. */
function scrollParentOf(node: HTMLElement | null): HTMLElement | null {
  for (let parent = node; parent; parent = parent.parentElement) {
    const overflowY = getComputedStyle(parent).overflowY;
    if ((overflowY === "auto" || overflowY === "scroll") && parent.scrollHeight > parent.clientHeight + 1) return parent;
  }
  return document.scrollingElement as HTMLElement | null;
}

/**
 * Đưa ô vừa chọn vào giữa bảng thuộc tính. Ba cột của trình dựng dán cố định (sticky) với chiều cao riêng nên cuộn vùng nội dung
 * không dời được ô trong bảng; vì vậy trước hết kéo cả trình dựng về đúng khung nhìn (không để tiêu đề tab bị cắt), rồi mới
 * căn giữa ô trong bảng. Màn hẹp (bảng không dán cố định) thì căn giữa ô trong khung nhìn của trang.
 * Không dùng scrollIntoView vì căn "start" đẩy ô sát mép trên và kéo cả trang đi quá xa.
 */
function centerInView(element: HTMLElement, panel: HTMLElement | null) {
  const outer = scrollParentOf(panel?.parentElement ?? element.parentElement);
  const area = () => !outer || outer === document.scrollingElement ? { top: 0, height: window.innerHeight } : outer.getBoundingClientRect();
  if (panel && getComputedStyle(panel).position === "sticky") {
    const view = area();
    const frame = panel.getBoundingClientRect();
    const top = frame.top - view.top;
    const overflow = frame.bottom - (view.top + view.height);
    // Đầu bảng bị cắt hoặc nằm quá thấp: kéo về mép trên khung nhìn; chỉ tràn phía dưới thì kéo vừa đủ mà không làm cắt đầu bảng.
    const delta = top < -1 ? top : overflow > 1 ? Math.min(overflow, Math.max(top, 0)) : top > view.height / 2 ? top : 0;
    if (Math.abs(delta) > 1) (outer ?? window).scrollBy({ top: delta, behavior: "instant" });
    if (panel.scrollHeight > panel.clientHeight + 1) {
      const box = panel.getBoundingClientRect();
      const rect = element.getBoundingClientRect();
      const move = rect.height > box.height * 0.9 ? rect.top - box.top - 12 : rect.top + rect.height / 2 - (box.top + box.height / 2);
      if (Math.abs(move) > 1) panel.scrollBy({ top: move, behavior: "instant" });
    }
    return;
  }
  const view = area();
  const rect = element.getBoundingClientRect();
  const move = rect.height > view.height * 0.9 ? rect.top - view.top - 12 : rect.top + rect.height / 2 - (view.top + view.height / 2);
  if (Math.abs(move) > 1) (outer ?? window).scrollBy({ top: move, behavior: "instant" });
}

/** Điều khiển đầu tiên của trường có mã `field` (thuộc tính data-field trên form) đang hiện trong bảng thuộc tính. */
function findFieldById(panel: HTMLElement, field: string): HTMLElement | null {
  const selector = 'input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="color"]):not([type="file"]), textarea, select, [contenteditable="true"], button';
  // Nhiều trường cùng mã có thể có mặt (một ở khối, một ở mục con); lấy ô đầu tiên đang hiện (không bị ẩn khi đang sửa một mục con).
  for (const wrapper of Array.from(panel.querySelectorAll<HTMLElement>("[data-field]"))) {
    if (wrapper.dataset.field !== field) continue;
    const control = wrapper.querySelector<HTMLElement>(selector);
    if (control && control.offsetParent !== null) return control;
  }
  return null;
}

/**
 * Mục con đang chọn trong trình dựng và phần đang thu gọn. `selectionRequest` là lần bấm trên canvas (theo mã do website gắn): chọn đúng
 * mục con rồi đưa con trỏ vào đúng trường sau khi bảng thuộc tính vẽ xong.
 */
export function useBuilderCanvasSelection({ layout, blocks, selectionRequest, detailPanel }: { layout: string; blocks: PageBlock[]; selectionRequest: BuilderSelectionRequest | null | undefined; detailPanel: RefObject<HTMLElement | null> }) {
  const [itemSelection, setItemSelection] = useState<BuilderCanvasSelection | null>(null);
  // Bấm trên canvas: chọn mục con theo mã do website gắn (điều chỉnh state ngay khi nhận lần bấm mới), rồi đưa con trỏ vào
  // đúng trường theo mã sau khi bảng thuộc tính vẽ xong. Không đoán theo chữ hiển thị.
  const [handledRequest, setHandledRequest] = useState(0);
  // Trình dựng ba vùng: bấm lại phần đang mở thì thu gọn danh sách mục con của phần đó (bảng thuộc tính vẫn giữ phần được chọn).
  const [collapsedIndex, setCollapsedIndex] = useState<number | null>(null);
  if (layout === "builder" && selectionRequest && selectionRequest.seq !== handledRequest) {
    setHandledRequest(selectionRequest.seq);
    if (collapsedIndex !== null) setCollapsedIndex(null);
    const block = selectionRequest.index >= 0 ? blocks[selectionRequest.index] : undefined;
    const found = block ? selectionFromItemId(block, selectionRequest.item, selectionRequest.field) : null;
    // Có trường cần focus thì để hàm tìm trường làm; chỉ có mục thì để bảng tự đưa con trỏ vào ô đầu của mục.
    setItemSelection(found ? { section: selectionRequest.index, item: { ...found, focus: !selectionRequest.field } } : null);
  }
  useEffect(() => {
    if (layout !== "builder" || !selectionRequest) return;
    const { item, field } = selectionRequest;
    if (!item && !field) return;
    const timers: number[] = [];
    const attempt = () => {
      const panel = detailPanel.current;
      if (!panel) return false;
      const firstTab = panel.querySelector<HTMLButtonElement>('[role="tab"]');
      if (firstTab && firstTab.getAttribute("aria-selected") === "false" && !firstTab.disabled) firstTab.click();
      if (!field) return true;
      const control = findFieldById(panel, field);
      if (!control) return false;
      control.focus({ preventScroll: true });
      // Đưa cả cụm chứa ô về giữa khung nhìn (cụm cao hơn khung thì căn đầu cụm), trong từng khung cuộn cha.
      const cluster = control.closest<HTMLElement>(".admin-list-item, label.admin-field, .admin-field") ?? control;
      centerInView(cluster, panel);
      // Sau khi chọn mục, các phần khác của danh sách bị ẩn và bảng đổi chiều cao làm vị trí cuộn bị kéo về đầu mục; căn lại vài lần cho tới khi ổn định.
      for (const delay of [250, 600]) timers.push(window.setTimeout(() => { if (cluster.isConnected) centerInView(cluster, detailPanel.current); }, delay));
      control.classList.add("admin-field-flash");
      timers.push(window.setTimeout(() => control.classList.remove("admin-field-flash"), 1400));
      return true;
    };
    timers.push(window.setTimeout(() => { if (!attempt()) timers.push(window.setTimeout(attempt, 350)); }, 180));
    return () => timers.forEach(timer => window.clearTimeout(timer));
    // Chỉ chạy khi có lần bấm mới (seq); không chạy lại mỗi lần gõ làm đổi nội dung.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectionRequest?.seq]);
  return { itemSelection, setItemSelection, collapsedIndex, setCollapsedIndex };
}

/**
 * Bảng thuộc tính của một thành phần: khi chọn một mục con (thẻ, số liệu…) thì ẩn mọi thứ ngoài mục đó, đánh dấu nhánh đang sửa và đưa con trỏ
 * vào ô đầu. Trả DOM về nguyên trạng khi đổi mục hoặc thoát. `tab` có mặt trong danh sách phụ thuộc để lọc lại khi đổi tab.
 */
export function useBuilderItemFilter(bodyRef: RefObject<HTMLDivElement | null>, itemSelection: BuilderItemSelection | null | undefined, tab: string, commonSettings: boolean) {
  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const reset = () => { body.classList.remove("admin-builder-editing-item"); body.querySelectorAll<HTMLElement>("[data-builder-filtered]").forEach(element => { element.hidden = false; element.removeAttribute("data-builder-filtered"); }); body.querySelectorAll<HTMLElement>("[data-builder-active-collection], [data-builder-item]").forEach(element => { element.removeAttribute("data-builder-active-collection"); element.hidden = false; }); };
    reset();
    // "Thiết lập chung" hiện đầy đủ nội dung của thành phần (kể cả danh sách mục); chỉ khi chọn một mục con mới lọc về mục đó.
    if (!itemSelection || commonSettings || itemSelection.path === "hero.layout") return;
    const animation = requestAnimationFrame(() => {
      const collection = Array.from(body.querySelectorAll<HTMLElement>("[data-builder-collection]")).find(element => element.dataset.builderCollection?.startsWith(itemSelection.heading));
      if (!collection) return;
      const group = itemSelection.parentIndex === undefined ? collection : collection.querySelector<HTMLElement>(`:scope > [data-builder-item="${itemSelection.parentIndex}"]`);
      const target = itemSelection.path === "hero.primary" ? collection : group?.querySelector<HTMLElement>(`:scope > [data-builder-item="${itemSelection.index}"]`) ?? group?.querySelector<HTMLElement>(`[data-builder-item="${itemSelection.index}"]`);
      if (!target) return;
      const panel = body.querySelector(".admin-block-tabs__panel");
      let top: HTMLElement = target;
      while (top.parentElement && top.parentElement !== panel) top = top.parentElement;
      top.setAttribute("data-builder-active-collection", "true");
      body.classList.add("admin-builder-editing-item");
      body.querySelectorAll<HTMLElement>("[data-builder-item]").forEach(element => { element.hidden = element !== target && !element.contains(target) && !target.contains(element); });
      let branch: HTMLElement = target;
      while (branch.parentElement && branch.parentElement !== panel) {
        for (const sibling of Array.from(branch.parentElement.children)) {
          if (sibling instanceof HTMLElement && sibling !== branch && sibling.tagName !== "LEGEND" && !sibling.classList.contains("admin-list-item__head")) { sibling.hidden = true; sibling.dataset.builderFiltered = "true"; }
        }
        branch = branch.parentElement;
      }
      if (itemSelection.focus !== false) target.querySelector<HTMLElement>("input:not(:disabled),textarea:not(:disabled),select:not(:disabled)")?.focus();
    });
    return () => { cancelAnimationFrame(animation); reset(); };
  }, [bodyRef, itemSelection, tab, commonSettings]);
}
