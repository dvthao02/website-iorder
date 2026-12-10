"use client";

import { useState, type FormEvent } from "react";
import { flushSync } from "react-dom";

import { AdminHelpTip } from "./admin-help-tip";

export type EditorView = "content" | "publish";

const tabs: ReadonlyArray<readonly [EditorView, string]> = [["content", "Nội dung & bố cục"], ["publish", "Xuất bản & SEO"]];

/**
 * Trang soạn thảo có trình dựng chia hai tab để trình dựng nằm ngay đầu màn hình. Cả hai tab luôn được vẽ, tab không chọn chỉ ẩn
 * bằng CSS: form đặt `data-view={view}`, mỗi phần đặt `data-editor-view` là tab chứa nó.
 */
export function useEditorViews() {
  const [view, setView] = useState<EditorView>("content");
  // Mở tab chứa phần tử trước khi cuộn hay đặt con trỏ tới nó.
  function revealElement(element: Element | null | undefined) {
    const target = element?.closest<HTMLElement>("[data-editor-view]")?.dataset.editorView as EditorView | undefined;
    if (target) flushSync(() => setView(target));
  }
  return {
    view,
    setView,
    reveal: (id: string) => revealElement(document.getElementById(id)),
    // Ô bắt buộc nằm ở tab đang ẩn thì trình duyệt không nhắc được.
    onInvalid: (event: FormEvent) => revealElement(event.target as Element),
  };
}

export function AdminEditorViewTabs({ view, onChange, help }: { view: EditorView; onChange: (view: EditorView) => void; /** Hướng dẫn của trang đang sửa, nằm trong ⓘ cuối hàng tab. */ help?: string }) {
  return <div className="admin-block-tabs admin-editor-views">
    <div aria-label="Phần đang sửa" className="contents" role="tablist">{tabs.map(([key, label]) => <button aria-selected={view === key} className="admin-block-tabs__tab" key={key} onClick={() => onChange(key)} role="tab" type="button">{label}</button>)}</div>
    {help ? <span className="admin-editor-views__help"><AdminHelpTip label="Hướng dẫn sửa trang">{help}</AdminHelpTip></span> : null}
  </div>;
}
