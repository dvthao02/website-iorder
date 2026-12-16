"use client";

import { useCallback, useEffect, useRef, useState, type FocusEvent, type MouseEvent, type ReactNode } from "react";

const defaultActive = '[aria-current="page"], [aria-current="location"]';

/**
 * Thanh trượt dọc "|" cho danh sách liên kết (danh mục hướng dẫn, mục lục bài viết): vạch xanh nằm cạnh mục đang chọn
 * (`aria-current`), trượt tới mục đang rê chuột/focus và trượt về khi rời ra — cùng cách hoạt động với vạch dưới menu đầu trang.
 * Tự đo lại khi mục đang chọn đổi (mục lục cuộn tới đâu tô tới đó), khi nhóm gập/mở (<details>) hoặc khung đổi cỡ.
 * Mục đang chọn nằm trong nhóm đang gập thì ẩn vạch. Vạch đặt ở mép trái khung; đường kẻ nền do CSS của nơi dùng vẽ.
 */
export function SlidingRail({ children, className = "", itemSelector = "a", activeSelector = defaultActive }: { children: ReactNode; className?: string; itemSelector?: string; activeSelector?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const hovered = useRef<HTMLElement | null>(null);
  const [bar, setBar] = useState({ top: 0, height: 0, visible: false, instant: true });

  const place = useCallback((instant = false) => {
    const element = root.current;
    if (!element) return;
    const target = hovered.current ?? element.querySelector<HTMLElement>(activeSelector);
    const hide = () => setBar((current) => ({ ...current, visible: false, instant: true }));
    // Mục nằm trong nhóm đang gập (<details> đóng) vẫn có thể còn khung đo được, nên kiểm tra thẳng.
    if (!target || target.closest("details:not([open])") || target.getClientRects().length === 0) { hide(); return; }
    const box = element.getBoundingClientRect(), item = target.getBoundingClientRect();
    let top = item.top - box.top, bottom = top + item.height;
    // Danh sách tự cuộn bên trong (mục lục dài có max-height): cắt vạch theo phần đang hiện, không để vạch thò ra ngoài khung.
    const scroller = scrollParent(target, element);
    if (scroller) {
      const view = scroller.getBoundingClientRect();
      top = Math.max(top, view.top - box.top);
      bottom = Math.min(bottom, view.bottom - box.top);
      if (bottom - top < 2) { hide(); return; }
    }
    setBar((current) => ({ top, height: bottom - top, visible: true, instant: instant || !current.visible }));
  }, [activeSelector]);

  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const measure = () => place();
    // Cuộn danh sách bên trong: vạch bám theo ngay, không trượt trễ.
    const follow = () => place(true);
    measure();
    const resize = new ResizeObserver(measure);
    resize.observe(element);
    const mutation = new MutationObserver(measure);
    mutation.observe(element, { attributes: true, attributeFilter: ["aria-current", "open"], subtree: true });
    element.addEventListener("scroll", follow, { capture: true, passive: true });
    void document.fonts?.ready.then(measure);
    return () => { resize.disconnect(); mutation.disconnect(); element.removeEventListener("scroll", follow, { capture: true }); };
  }, [place]);

  const pick = (event: MouseEvent<HTMLDivElement> | FocusEvent<HTMLDivElement>) => {
    const item = (event.target as Element).closest<HTMLElement>(itemSelector);
    if (!item || !event.currentTarget.contains(item) || item === hovered.current) return;
    hovered.current = item;
    place();
  };
  const release = () => { hovered.current = null; place(); };

  return <div className={`sliding-rail ${className}`} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) release(); }} onFocus={pick} onMouseLeave={release} onMouseOver={pick} ref={root}>
    {children}
    <span aria-hidden="true" className="sliding-rail__bar" data-instant={bar.instant} data-visible={bar.visible} style={{ height: bar.height, transform: `translateY(${bar.top}px)` }} />
  </div>;
}

/** Khung cuộn dọc gần nhất của mục, nằm trong thanh trượt (không tính chính khung thanh trượt). */
function scrollParent(item: HTMLElement, root: HTMLElement) {
  for (let node = item.parentElement; node && node !== root; node = node.parentElement) {
    const overflow = getComputedStyle(node).overflowY;
    if ((overflow === "auto" || overflow === "scroll") && node.scrollHeight > node.clientHeight) return node;
  }
  return null;
}
