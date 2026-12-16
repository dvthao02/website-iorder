"use client";

import { useEffect, useRef, useState } from "react";

import { useT } from "./messages-provider";
import { SlidingRail } from "./sliding-rail";

type Entry = { id: string; text: string; level: 2 | 3 };

/**
 * Mục lục bám theo khi cuộn (cột phải của bài viết, bài hướng dẫn): mục đang đọc được tô đậm — là tiêu đề cuối cùng
 * đã cuộn qua mép trên (dưới header). Bấm mục thì nhảy tới tiêu đề (neo #id, có chừa chỗ cho header).
 */
export function ArticleToc({ entries, title, label }: { entries: Entry[]; title?: string; label?: string }) {
  const t = useT();
  const [active, setActive] = useState(entries[0]?.id ?? "");
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      let current = entries[0]?.id ?? "";
      for (const entry of entries) {
        const element = document.getElementById(entry.id);
        if (element && element.getBoundingClientRect().top <= 140) current = entry.id;
      }
      setActive(current);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => { window.removeEventListener("scroll", schedule); window.removeEventListener("resize", schedule); cancelAnimationFrame(frame); };
  }, [entries]);

  // Mục lục dài tự cuộn bên trong khung (max-height): mục đang đọc ra khỏi phần đang hiện thì cuộn khung để mục đó nằm
  // khoảng 1/3 từ trên, còn thấy vài mục kế tiếp. Chỉ cuộn khung mục lục, không đụng tới cuộn trang.
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const box = list.current;
    const link = box?.querySelector<HTMLElement>('[aria-current="location"]');
    if (!box || !link || box.scrollHeight <= box.clientHeight) return;
    const view = box.getBoundingClientRect(), item = link.getBoundingClientRect();
    const margin = Math.min(item.height, view.height / 4);
    if (item.top >= view.top + margin && item.bottom <= view.bottom - margin) return;
    const top = box.scrollTop + item.top - view.top - (box.clientHeight - item.height) / 3;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    box.scrollTo({ top: Math.max(0, top), behavior: reduce ? "auto" : "smooth" });
  }, [active]);

  return <nav aria-label={label ?? t("article.tocLabel")} className="article-toc">
    <p className="article-toc__title">{title ?? t("article.tocTitle")}</p>
    <SlidingRail><ol ref={list}>{entries.map((entry) => <li data-level={entry.level} key={entry.id}>
      <a aria-current={entry.id === active ? "location" : undefined} href={`#${entry.id}`}>{entry.text}</a>
    </li>)}</ol></SlidingRail>
  </nav>;
}
