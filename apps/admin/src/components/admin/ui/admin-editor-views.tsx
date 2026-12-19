"use client";

import { createContext, useContext, useState, type FormEvent } from "react";
import { createPortal, flushSync } from "react-dom";

import { AdminHelpTip } from "./admin-help-tip";

/**
 * Chỗ dành cho thanh tab trong tiêu đề của AdminDetailPanel: `null` khi khung đã có nhưng chỗ đó chưa gắn vào trang (lần dựng đầu, lúc tải),
 * `undefined` khi không nằm trong AdminDetailPanel (ví dụ khi dựng riêng) thì tab nằm tại chỗ.
 */
export const AdminEditorViewsSlot = createContext<HTMLElement | null | undefined>(undefined);

export type EditorView = "content" | "layout" | "publish";
type EditorViewTab = readonly [EditorView, string];

const builderTabs: ReadonlyArray<EditorViewTab> = [["content", "Nội dung & bố cục"], ["publish", "Xuất bản & SEO"]];

/**
 * Mọi trang soạn thảo chia tab: nội dung nằm ngay đầu màn hình, đăng bài và SEO ở tab cuối. Phần nằm ở tab không chọn được ẩn
 * bằng CSS: form đặt `data-view={view}`, mỗi phần đặt `data-editor-view` là tab chứa nó.
 */
export function useEditorViews(initialView: EditorView = "content") {
  const [view, setView] = useState<EditorView>(initialView);
  // Mở tab chứa phần tử trước khi cuộn hay đặt con trỏ tới nó.
  function revealElement(element: Element | null | undefined) {
    const target = element?.closest<HTMLElement>("[data-editor-view]")?.dataset.editorView as EditorView | undefined;
    if (target) flushSync(() => setView(target));
  }
  return {
    view,
    setView,
    revealElement,
    reveal: (id: string) => revealElement(document.getElementById(id)),
    // Ô bắt buộc nằm ở tab đang ẩn thì trình duyệt không nhắc được. Trình duyệt chỉ nhắc ô lỗi đầu tiên nên mở tab của ô đó.
    onInvalid: (event: FormEvent<HTMLFormElement>) => {
      if (event.currentTarget.querySelector("input:invalid, select:invalid, textarea:invalid") === event.target) revealElement(event.target as Element);
    },
  };
}

export function AdminEditorViewTabs({ view, onChange, help, tabs = builderTabs }: { view: EditorView; onChange: (view: EditorView) => void; tabs?: ReadonlyArray<EditorViewTab>; /** Hướng dẫn của trang đang sửa, nằm trong ⓘ cuối hàng tab. */ help?: string }) {
  const slot = useContext(AdminEditorViewsSlot);
  const bar = <div className="admin-block-tabs admin-editor-views">
    <div aria-label="Phần đang sửa" className="contents" role="tablist">{tabs.map(([key, label]) => <button aria-selected={view === key} className="admin-block-tabs__tab" key={key} onClick={() => onChange(key)} role="tab" type="button">{label}</button>)}</div>
    {help ? <span className="admin-editor-views__help"><AdminHelpTip label="Hướng dẫn sửa trang">{help}</AdminHelpTip></span> : null}
  </div>;
  if (slot) return createPortal(bar, slot);
  // Chưa có chỗ trên tiêu đề: chỉ để dấu cho CSS giữ sẵn hàng tab, tránh tiêu đề cao thêm và đẩy cả trang xuống khi tab chuyển lên.
  return slot === null ? <span data-editor-views-pending="" hidden /> : bar;
}
