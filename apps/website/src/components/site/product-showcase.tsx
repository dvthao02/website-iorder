"use client";

import Image from "next/image";
import { ArrowRight, Check, ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type KeyboardEvent } from "react";
import { EquipmentImagePlaceholder } from "./equipment-image-placeholder";
import { useT } from "./messages-provider";
import { SiteLink as Link } from "./site-link";

// tab: chữ trên thanh chọn (công suất của thiết bị, tên của phần mềm); label: nhãn viên thuốc trên tên (null = không hiện);
// specs: các dòng thông số chính (thiết bị); points: các ý nổi bật có dấu tích (Số liệu của phần mềm/giải pháp).
export type ShowcaseProduct = { id: string; href: string; name: string; tab: string; label: string | null; summary: string | null; coverUrl: string | null; coverAlt: string | null; specs: Array<{ label: string; value: string }>; points: string[] };

const autoplayMs = 6000;
const reducedMotionQuery = "(prefers-reduced-motion: reduce)";
function subscribeReducedMotion(onChange: () => void) {
  const query = window.matchMedia(reducedMotionQuery);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

// Một trang trình chiếu: ảnh lớn bên trái, bên phải nhãn, tên, tóm tắt, thông số/ý nổi bật và nút xem chi tiết.
function ShowcaseSlide({ item, t }: { item: ShowcaseProduct; t: ReturnType<typeof useT> }) {
  return <div className="product-showcase__slide">
    <div className="product-showcase__media">{item.coverUrl ? <Image alt={item.coverAlt ?? item.name} className="product-showcase__image" height={900} sizes="(min-width: 900px) 50vw, 100vw" src={item.coverUrl} width={1200} /> : <EquipmentImagePlaceholder label={t("common.noImage")} size={48} />}</div>
    <div className="product-showcase__body">
      {item.label ? <p className="product-showcase__label">{item.label}</p> : null}
      <h3 className="product-showcase__name">{item.name}</h3>
      {item.summary ? <p className="product-showcase__summary">{item.summary}</p> : null}
      {item.specs.length ? <dl className="product-showcase__specs">{item.specs.map((spec, i) => <div className="product-showcase__spec" key={i}><dt>{spec.label}</dt><dd>{spec.value}</dd></div>)}</dl> : null}
      {item.points.length ? <ul className="product-showcase__points">{item.points.map((point) => <li key={point}><Check aria-hidden="true" size={18} strokeWidth={2.6} />{point}</li>)}</ul> : null}
      <Link className="button button--primary product-showcase__cta" href={item.href}>{t("evProducts.viewDetail")}<ArrowRight aria-hidden="true" size={18} /></Link>
    </div>
  </div>;
}

// Trình chiếu sản phẩm chính (khối Danh sách nội dung, kiểu "Trình chiếu sản phẩm"; nguồn Thiết bị, Phần mềm hoặc Giải pháp):
// thanh chọn phía trên, bên dưới ảnh lớn trên nền có chữ thương hiệu chìm, bên phải nhãn, tên, tóm tắt, thông số/ý nổi bật và nút xem chi tiết.
// Tự chuyển sau mỗi 6 giây với thanh tiến trình dưới số thứ tự; dừng khi rê chuột hoặc focus vào khung, có nút Tạm dừng/Tiếp tục,
// không tự chạy khi người dùng chọn giảm chuyển động. Thanh chọn là tablist: mũi tên trái/phải, Home/End đổi tab.
export function ProductShowcase({ dark = false, items, watermark }: { dark?: boolean; items: ShowcaseProduct[]; watermark: string }) {
  const t = useT();
  const id = useId();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovering, setHovering] = useState(false);
  // Máy chủ coi như giảm chuyển động (không tự chạy) cho tới khi trình duyệt đọc được cài đặt thật.
  const reducedMotion = useSyncExternalStore(subscribeReducedMotion, () => window.matchMedia(reducedMotionQuery).matches, () => true);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const count = items.length;
  const go = useCallback((next: number, focus = false) => {
    const target = (next + count) % count;
    setIndex(target);
    if (focus) tabs.current[target]?.focus();
  }, [count]);
  const running = count > 1 && !paused && !hovering && !reducedMotion;
  useEffect(() => {
    if (!running) return;
    const timer = window.setTimeout(() => setIndex((current) => (current + 1) % count), autoplayMs);
    return () => window.clearTimeout(timer);
  }, [running, index, count]);
  const current = items[index];
  if (!current) return null;
  const onTabKey = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") { event.preventDefault(); go(index + (event.key === "ArrowRight" ? 1 : -1), true); }
    if (event.key === "Home" || event.key === "End") { event.preventDefault(); go(event.key === "Home" ? 0 : count - 1, true); }
  };
  return <div className={dark ? "product-showcase product-showcase--dark" : "product-showcase"} data-running={running} onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setHovering(false); }} onFocus={() => setHovering(true)} onMouseEnter={() => setHovering(true)} onMouseLeave={() => setHovering(false)}>
    {count > 1 ? <div className="product-showcase__tabs" role="tablist">{items.map((item, i) => <button aria-controls={`${id}-panel`} aria-selected={i === index} className="product-showcase__tab" id={`${id}-tab-${i}`} key={item.id} onClick={() => go(i)} onKeyDown={onTabKey} ref={(node) => { tabs.current[i] = node; }} role="tab" tabIndex={i === index ? 0 : -1} title={item.tab} type="button">{item.tab}</button>)}</div> : null}
    <div aria-labelledby={count > 1 ? `${id}-tab-${index}` : undefined} className="product-showcase__stage" id={`${id}-panel`} role={count > 1 ? "tabpanel" : undefined}>
      {watermark ? <span aria-hidden="true" className="product-showcase__watermark">{watermark}</span> : null}
      <span aria-hidden="true" className="product-showcase__glow" />
      <ShowcaseSlide item={current} key={current.id} t={t} />
    </div>
    {count > 1 ? <div className="product-showcase__controls">
      <button aria-label={t("evProducts.previous")} className="product-showcase__arrow" onClick={() => go(index - 1)} type="button"><ChevronLeft aria-hidden="true" size={22} /></button>
      <ol className="product-showcase__dots">{items.map((item, i) => <li key={item.id}><button aria-current={i === index} aria-label={t("evProducts.goTo", { index: i + 1 })} className="product-showcase__dot" onClick={() => go(i)} type="button">{String(i + 1).padStart(2, "0")}{i === index ? <span aria-hidden="true" className="product-showcase__progress" key={`${index}-${running}`} style={{ animationDuration: `${autoplayMs}ms` }} /> : null}</button></li>)}</ol>
      <button aria-label={t("evProducts.next")} className="product-showcase__arrow" onClick={() => go(index + 1)} type="button"><ChevronRight aria-hidden="true" size={22} /></button>
      {reducedMotion ? null : <button aria-label={paused ? t("evProducts.play") : t("evProducts.pause")} className="product-showcase__arrow product-showcase__toggle" onClick={() => setPaused((value) => !value)} type="button">{paused ? <Play aria-hidden="true" size={18} /> : <Pause aria-hidden="true" size={18} />}</button>}
    </div> : null}
  </div>;
}
