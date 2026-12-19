"use client";

import { ArrowUpRight, ChevronLeft, ChevronRight, FileText, Maximize2, Minimize2, X } from "lucide-react";
import Image from "next/image";
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useT } from "./messages-provider";
import { SiteLink } from "./site-link";

export type DocumentCard = {
  title: string;
  /** Dòng ngắn dưới tiêu đề, ví dụ "Xem giấy chứng nhận". */
  caption: string | null;
  /** Có đường dẫn (ví dụ tệp PDF) thì bấm thẻ là đi tới đó; không có thì mở ảnh lớn ngay trên trang. */
  href: string | null;
  image: { url: string; alt: string; width: number | null; height: number | null } | null;
};

// Rê chuột giữ yên chừng này thì ảnh được phóng to cạnh thẻ.
const hoverDelayMs = 550;
const previewWidth = 340;
// Tự trượt sang thẻ kế tiếp sau mỗi chừng này; tới cuối thì quay về đầu.
const autoSlideMs = 3500;
const slideMs = 850;
const rewindMs = 1400;
const easeInOut = (progress: number) => progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;

type Preview = { index: number; x: number; y: number };

const isExternal = (href: string) => /^(https?:)?\/\//i.test(href);
// Khổ A4 dọc khi tệp chưa ghi kích thước ảnh; chỉ dùng để giữ tỉ lệ trước khi ảnh tải xong.
const fallbackSize = { width: 1240, height: 1754 };

/**
 * Kích thước ảnh trong khung xem ngay từ lúc chưa tải xong: nếu để `width: auto` thì ảnh chưa tải rộng 0 và cả khung (rộng theo ảnh) co lại, tiêu đề
 * bị xuống dòng từng chữ. Tính từ tỉ lệ ảnh: không vượt cỡ gốc, chiều ngang màn hình (96vw) và chiều cao còn lại của khung (cùng giới hạn với CSS).
 */
export function viewerImageStyle(width: number, height: number) {
  return { width: `min(${width}px, 96vw, calc((100dvh - 7.5rem) * ${width} / ${height}))`, height: "auto", aspectRatio: `${width} / ${height}` };
}

export type DocumentGridVariant = "grid" | "showcase";

function CardFace({ card, eager, variant }: { card: DocumentCard; eager: boolean; variant: DocumentGridVariant }) {
  // "Trình diễn": tờ giấy lớn tỉ lệ đứng đồng đều (ảnh nằm gọn bên trong) và thanh tiêu đề đậm ngay bên dưới.
  if (variant === "showcase") return <>
    <span className="document-showcase__sheet">
      {card.image
        ? <Image alt={card.image.alt} className="document-showcase__image" fill loading={eager ? "eager" : undefined} sizes="(min-width: 1024px) 34vw, (min-width: 640px) 50vw, 86vw" src={card.image.url} />
        : <span aria-hidden="true" className="document-showcase__empty"><FileText size={56} strokeWidth={1.2} /></span>}
    </span>
    <span className="document-showcase__caption">
      <strong data-builder-field="title">{card.title}</strong>
      {card.caption ? <span data-builder-field="description">{card.caption}</span> : null}
    </span>
  </>;
  return <>
    <span className="document-card__frame">
      {card.image
        ? <span className="document-card__sheet"><Image alt={card.image.alt} className="document-card__image" fill loading={eager ? "eager" : undefined} sizes="(min-width: 1280px) 16vw, (min-width: 640px) 28vw, 44vw" src={card.image.url} /></span>
        : <span aria-hidden="true" className="document-card__empty"><FileText size={40} strokeWidth={1.4} /></span>}
    </span>
    <span className="document-card__meta">
      <strong data-builder-field="title">{card.title}</strong>
      <ArrowUpRight aria-hidden="true" size={18} />
    </span>
    {card.caption ? <span className="document-card__caption" data-builder-field="description">{card.caption}</span> : null}
  </>;
}

type Translate = ReturnType<typeof useT>;
type CardImage = NonNullable<DocumentCard["image"]>;

// Ảnh phóng to nổi cạnh thẻ khi rê chuột (gắn thẳng vào body để không bị khung trượt cắt mất).
function previewPortal(previewCard: DocumentCard | null, preview: Preview | null) {
  if (!previewCard?.image || !preview) return null;
  return createPortal(<div aria-hidden="true" className="document-preview" style={{ left: preview.x, top: preview.y }}>
  <Image alt="" className="document-preview__image" height={previewCard.image.height ?? fallbackSize.height} sizes="340px" src={previewCard.image.url} width={previewCard.image.width ?? fallbackSize.width} />
  <span className="document-preview__title">{previewCard.title}</span>
  </div>, document.body);
}

type ViewerPanelProps = {
  close: () => void;
  fullscreen: { supported: boolean; active: boolean };
  image: CardImage;
  panelRef: React.RefObject<HTMLDivElement | null>;
  position: number;
  step: (direction: 1 | -1) => void;
  t: Translate;
  title: string;
  titleId: string;
  toggleFullscreen: () => void;
  total: number;
};

function DocumentViewerPanel({ close, fullscreen, image, panelRef, position, step, t, title, titleId, toggleFullscreen, total }: ViewerPanelProps) {
  return <div className="document-viewer__panel" ref={panelRef}>
    <div className="document-viewer__bar">
      <p className="document-viewer__title" id={titleId}>{title}</p>
      {total > 1 ? <span aria-live="polite" className="document-viewer__count">{t("documents.counter", { current: position + 1, total })}</span> : null}
      {fullscreen.supported ? <button aria-label={t(fullscreen.active ? "documents.exitFullscreen" : "documents.fullscreen")} className="document-viewer__button document-viewer__button--icon" onClick={toggleFullscreen} title={t(fullscreen.active ? "documents.exitFullscreen" : "documents.fullscreen")} type="button">{fullscreen.active ? <Minimize2 aria-hidden="true" size={18} /> : <Maximize2 aria-hidden="true" size={18} />}</button> : null}
      <button aria-label={t("documents.close")} className="document-viewer__button document-viewer__button--icon" onClick={close} type="button"><X aria-hidden="true" size={18} /></button>
    </div>
    <div className="document-viewer__stage">
      <Image alt={image.alt} className="document-viewer__image" height={image.height ?? fallbackSize.height} sizes="(min-width: 1024px) 640px, 96vw" src={image.url} style={viewerImageStyle(image.width ?? fallbackSize.width, image.height ?? fallbackSize.height)} width={image.width ?? fallbackSize.width} />
      {total > 1 ? <>
        <button aria-label={t("documents.previous")} className="document-viewer__nav document-viewer__nav--previous" onClick={() => step(-1)} type="button"><ChevronLeft aria-hidden="true" size={22} /></button>
        <button aria-label={t("documents.next")} className="document-viewer__nav document-viewer__nav--next" onClick={() => step(1)} type="button"><ChevronRight aria-hidden="true" size={22} /></button>
      </> : null}
    </div>
  </div>;
}


// "Giấy tờ, chứng nhận": một hàng thẻ trượt ngang (cuộn, vuốt hoặc bấm mũi tên) có ảnh bản chụp trong khung nhạt. Rê chuột giữ yên vài phần giây thì
// ảnh phóng to nổi lên trên thẻ; bấm thẻ mở ảnh đầy đủ trong hộp thoại (Esc, bấm nền hoặc nút Đóng để thoát, mũi tên trái/phải chuyển giữa các giấy tờ).
// Hàng tự trượt từng thẻ, dừng khi rê chuột/chạm/focus vào hàng hoặc đang mở ảnh lớn, và không tự trượt khi người dùng bật giảm chuyển động.
// Thẻ có đường dẫn thì là liên kết thường, không mở hộp thoại. Màn hình cảm ứng không có bước phóng to khi rê chuột.
export function DocumentGrid({ cards, eager = false, variant = "grid" }: { cards: DocumentCard[]; eager?: boolean; variant?: DocumentGridVariant }) {
  const showcase = variant === "showcase";
  const t = useT();
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLUListElement>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const interacting = useRef(false);
  const [current, setCurrent] = useState<number | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [fullscreen, setFullscreen] = useState({ supported: false, active: false });
  const [edges, setEdges] = useState({ start: false, end: false });
  // Giấy tờ xem được trong hộp thoại: có ảnh và không phải liên kết.
  const viewable = useMemo(() => cards.flatMap((card, index) => card.image && !card.href ? [index] : []), [cards]);
  const position = current === null ? -1 : viewable.indexOf(current);
  const card = current === null ? null : cards[current];
  const previewCard = preview ? cards[preview.index] : null;

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (current !== null && !element.open) element.showModal();
    if (current === null && element.open) element.close();
  }, [current]);
  useEffect(() => {
    if (current === null) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = overflow; };
  }, [current]);

  const clearHover = useCallback(() => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    hoverTimer.current = null;
    setPreview(null);
  }, []);
  useEffect(() => clearHover, [clearHover]);

  // Hiện mũi tên theo phía còn thẻ bị che; cập nhật khi cuộn, đổi cỡ khung hoặc đổi số thẻ.
  const measure = useCallback(() => {
    const element = track.current;
    if (!element) return;
    const start = element.scrollLeft > 4;
    const end = element.scrollLeft + element.clientWidth < element.scrollWidth - 4;
    setEdges(previous => previous.start === start && previous.end === end ? previous : { start, end });
  }, []);
  useEffect(() => {
    measure();
    const element = track.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [measure, cards]);

  // Trượt bằng hoạt ảnh tự vẽ (giảm tốc đầu và cuối) thay cho cuộn mượt của trình duyệt, vì cuộn mượt bị scroll-snap giật và khác nhau giữa trình duyệt.
  const frame = useRef<number | null>(null);
  const stopSlide = useCallback(() => {
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    frame.current = null;
    if (track.current) track.current.style.scrollSnapType = "";
  }, []);
  const slideTo = useCallback((target: number, duration: number) => {
    const element = track.current;
    if (!element) return;
    stopSlide();
    const from = element.scrollLeft;
    const to = Math.max(0, Math.min(target, element.scrollWidth - element.clientWidth));
    if (duration <= 0 || Math.abs(to - from) < 1) { element.scrollLeft = to; return; }
    element.style.scrollSnapType = "none";
    const began = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - began) / duration);
      element.scrollLeft = from + (to - from) * easeInOut(progress);
      if (progress < 1) { frame.current = requestAnimationFrame(tick); return; }
      frame.current = null;
      element.style.scrollSnapType = "";
    };
    frame.current = requestAnimationFrame(tick);
  }, [stopSlide]);
  useEffect(() => stopSlide, [stopSlide]);

  // Bước một thẻ = bề rộng thẻ + khoảng cách; dùng để trượt đúng điểm bắt của từng thẻ.
  const cardStep = useCallback(() => {
    const element = track.current;
    if (!element) return 0;
    const first = element.firstElementChild as HTMLElement | null;
    const gap = parseFloat(getComputedStyle(element).columnGap) || 0;
    return (first?.offsetWidth ?? element.clientWidth * 0.5) + gap;
  }, []);
  const reducedMotion = useCallback(() => typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches, []);

  // Dùng ref cho trạng thái mở ảnh lớn để bộ hẹn giờ không bị dựng lại mỗi lần mở/đóng.
  const viewerOpen = useRef(false);
  useEffect(() => { viewerOpen.current = current !== null; }, [current]);
  useEffect(() => {
    if (cards.length < 2 || reducedMotion()) return;
    const timer = setInterval(() => {
      const element = track.current;
      if (!element || interacting.current || viewerOpen.current || document.hidden) return;
      if (element.scrollWidth <= element.clientWidth + 4) return;
      if (element.scrollLeft + element.clientWidth >= element.scrollWidth - 4) slideTo(0, rewindMs);
      else slideTo(element.scrollLeft + cardStep(), slideMs);
    }, autoSlideMs);
    return () => clearInterval(timer);
  }, [cards.length, cardStep, reducedMotion, slideTo]);

  const scrollByPage = useCallback((direction: 1 | -1) => {
    const element = track.current;
    if (!element) return;
    clearHover();
    const step = cardStep() || element.clientWidth;
    const count = Math.max(1, Math.floor(element.clientWidth / step));
    const aligned = Math.round(element.scrollLeft / step) * step;
    slideTo(aligned + direction * count * step, reducedMotion() ? 0 : slideMs + 150);
  }, [cardStep, clearHover, reducedMotion, slideTo]);

  const startHover = useCallback((event: React.PointerEvent<HTMLElement>, index: number) => {
    // Kiểu "trình diễn" đã hiện ảnh lớn sẵn nên không cần phóng to khi rê chuột.
    if (event.pointerType !== "mouse" || showcase) return;
    const target = event.currentTarget;
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    hoverTimer.current = setTimeout(() => {
      const rect = target.getBoundingClientRect();
      const card = cards[index];
      const width = Math.min(previewWidth, window.innerWidth - 24);
      // Chiều cao khung xem trước = ảnh theo tỉ lệ (không quá 76% màn hình) + viền và tiêu đề; dùng để giữ trọn khung trong màn hình.
      const ratio = (card?.image?.height ?? fallbackSize.height) / (card?.image?.width ?? fallbackSize.width);
      const height = Math.min((width - 20) * ratio, window.innerHeight * 0.76 - 48) + 62;
      const halfWidth = width / 2 + 12;
      const halfHeight = height / 2 + 12;
      const x = Math.min(Math.max(rect.left + rect.width / 2, halfWidth), window.innerWidth - halfWidth);
      const y = halfHeight * 2 >= window.innerHeight ? window.innerHeight / 2 : Math.min(Math.max(rect.top + rect.height / 2, halfHeight), window.innerHeight - halfHeight);
      setPreview({ index, x, y });
    }, hoverDelayMs);
  }, [cards, showcase]);

  // Toàn màn hình cho hộp thoại ảnh; trình duyệt không hỗ trợ (ví dụ iPhone) thì không hiện nút.
  useEffect(() => {
    const sync = () => setFullscreen({ supported: Boolean(document.fullscreenEnabled), active: document.fullscreenElement !== null });
    sync();
    document.addEventListener("fullscreenchange", sync);
    return () => document.removeEventListener("fullscreenchange", sync);
  }, []);
  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    // Phần tử <dialog> không vào toàn màn hình được (trình duyệt báo lỗi), nên đưa khung bên trong vào.
    else void panel.current?.requestFullscreen().catch(() => undefined);
  }, []);

  const close = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    setCurrent(null);
  }, []);
  const step = useCallback((direction: 1 | -1) => {
    if (viewable.length < 2 || position < 0) return;
    setCurrent(viewable[(position + direction + viewable.length) % viewable.length]);
  }, [position, viewable]);

  return <>
    <div className={showcase ? "document-carousel document-carousel--showcase" : "document-carousel"} onBlur={() => { interacting.current = false; }} onFocus={() => { interacting.current = true; }} onPointerEnter={() => { interacting.current = true; }} onPointerLeave={() => { interacting.current = false; }}>
      {edges.start ? <button aria-label={t("documents.previous")} className="document-carousel__nav document-carousel__nav--previous" onClick={() => scrollByPage(-1)} type="button"><ChevronLeft aria-hidden="true" size={20} /></button> : null}
      {edges.end ? <button aria-label={t("documents.next")} className="document-carousel__nav document-carousel__nav--next" onClick={() => scrollByPage(1)} type="button"><ChevronRight aria-hidden="true" size={20} /></button> : null}
    <ul className={showcase ? "document-grid document-grid--showcase" : "document-grid"} onPointerDown={stopSlide} onScroll={() => { measure(); clearHover(); }} onTouchStart={stopSlide} onWheel={stopSlide} ref={track}>
      {cards.map((item, index) => {
        const face = <CardFace card={item} eager={eager && index < (showcase ? 3 : 5)} variant={variant} />;
        const label = t("documents.view", { name: item.title });
        let content;
        if (item.href) {
          content = isExternal(item.href)
            ? <a className="document-card__open" data-builder-field="href" href={item.href} rel="noopener noreferrer" target="_blank">{face}</a>
            : <SiteLink className="document-card__open" data-builder-field="href" href={item.href}>{face}</SiteLink>;
        } else if (item.image) {
          content = <button aria-haspopup="dialog" aria-label={label} className="document-card__open" onClick={() => setCurrent(index)} type="button">{face}</button>;
        } else {
          content = <div className="document-card__open document-card__open--static">{face}</div>;
        }
        return <li className={showcase ? "document-card document-card--showcase" : "document-card"} data-builder-item={`items:${index}`} key={`${item.title}-${index}`} onClickCapture={clearHover} onPointerEnter={item.image ? event => startHover(event, index) : undefined} onPointerLeave={clearHover}>{content}</li>;
      })}
    </ul>
    </div>
    {previewPortal(previewCard, preview)}
    <dialog aria-labelledby={titleId} className="document-viewer" onClick={event => { if (event.target === event.currentTarget) close(); }} onClose={close} onKeyDown={event => { if (event.key === "ArrowLeft") step(-1); if (event.key === "ArrowRight") step(1); }} ref={dialog}>
      {card?.image ? <DocumentViewerPanel close={close} fullscreen={fullscreen} image={card.image} panelRef={panel} position={position} step={step} t={t} title={card.title} titleId={titleId} toggleFullscreen={toggleFullscreen} total={viewable.length} /> : null}
    </dialog>
  </>;
}
