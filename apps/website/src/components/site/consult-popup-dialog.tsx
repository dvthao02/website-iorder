"use client";

import { ArrowRight, ChevronDown, CircleCheck, ExternalLink, Phone, ShieldCheck, X } from "lucide-react";
import Image from "next/image";
import { useCallback, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";

import type { ConsultPopup as ConsultPopupSettings } from "@iorder/shared/server/settings/consult-popup.contract";
import { isPopupExternalLink } from "@iorder/shared/server/settings/popup-link";
import { consultPopupPromoLayout, consultPopupPromoPresentation } from "@iorder/shared/server/settings/consult-popup.presentation";
import { consultPopupImageSizes, consultPopupRemember, consultPopupSubmittedDays, type ConsultPopupKind } from "@/lib/consult-popup-behavior";
import { submitLead, warmLeadToken } from "@/lib/submit-lead";
import { Field, inputClassName } from "./lead-form";
import { Message } from "../ui/message";
import { useT } from "./messages-provider";
import { PhoneInput } from "./phone-input";
import { SiteLink } from "./site-link";

const focusable = 'a[href], button:not([disabled]), input:not([disabled]):not([tabindex="-1"]), select:not([disabled]), textarea:not([disabled])';

export type PopupImage = { url: string; alt: string; width: number | null; height: number | null };
export type ConsultPopupDialogProps = {
  popup: ConsultPopupSettings;
  image: PopupImage | null;
  hotline: string | null;
  pathname: string;
  kind: ConsultPopupKind;
  storageKey: string;
  close: (days: number) => void;
  /** Bỏ hộp lần này mà không ghi nhớ là khách đã đóng (ví dụ ảnh quảng cáo không tải được), để lần sau còn cơ hội hiện lại. */
  abandon: () => void;
};

function PromoLink({ href, className, label, onClick, children }: { href: string; className: string; label?: string; onClick: () => void; children: ReactNode }) {
  if (isPopupExternalLink(href)) return <a aria-label={label} className={className} href={href} onClick={onClick} rel="noopener noreferrer" target="_blank">{children}</a>;
  if (!href.startsWith("/")) return <a aria-label={label} className={className} href={href} onClick={onClick}>{children}</a>;
  return <SiteLink aria-label={label} className={className} href={href} onClick={onClick}>{children}</SiteLink>;
}

// Chờ tối đa chừng này mili giây để ảnh tải xong trước khi hiện quảng cáo; quá hạn thì coi như ảnh hỏng.
const imageWaitMs = 4_000;

// Quảng cáo có ảnh chỉ hiện khi ảnh đã tải xong: không để khách thấy khung trắng chỉ có nút đóng rồi nội dung nhảy vào.
// Trong lúc chờ chỉ có một ảnh vô hình cùng `sizes` với ảnh thật nên trình duyệt tải đúng bản sẽ dùng.
// Ảnh hỏng: bố cục lấy ảnh làm nội dung (chỉ ảnh, chia đôi) thì bỏ lần này; thẻ tiêu chuẩn vẫn hiện, chỉ không có ảnh.
export function ConsultPopupDialog(props: ConsultPopupDialogProps) {
  const { abandon, image, kind, popup } = props;
  const layout = consultPopupPromoLayout(popup.promo.layout, image !== null);
  const awaited = kind === "promo" && image !== null && (layout.banner || layout.showImage) ? image : null;
  const awaitedUrl = awaited?.url ?? null;
  const imageRequired = popup.promo.layout === "image" || popup.promo.layout === "split";
  const [imageState, setImageState] = useState<"loading" | "ready" | "failed">(awaitedUrl ? "loading" : "ready");
  const skip = imageState === "failed" && imageRequired;

  useEffect(() => {
    if (!awaitedUrl) return;
    const timer = window.setTimeout(() => setImageState((current) => current === "loading" ? "failed" : current), imageWaitMs);
    return () => window.clearTimeout(timer);
  }, [awaitedUrl]);
  useEffect(() => { if (skip) abandon(); }, [abandon, skip]);

  if (awaited && imageState === "loading") {
    return <Image alt="" aria-hidden="true" className="consult-popup__preload" height={awaited.height ?? 1} loading="eager" onError={() => setImageState("failed")} onLoad={() => setImageState("ready")} sizes={consultPopupImageSizes(popup.promo.layout)} src={awaited.url} width={awaited.width ?? 1} />;
  }
  if (skip) return null;
  return <PopupContent {...props} image={imageState === "failed" ? null : image} />;
}

type Translate = ReturnType<typeof useT>;
type PromoLayout = ConsultPopupSettings["promo"]["layout"];

function popupPanelClass(banner: boolean, promo: boolean, layout: PromoLayout) {
  if (banner) return "consult-popup__panel consult-popup__panel--banner";
  return promo ? `consult-popup__panel consult-popup__panel--promo consult-popup__panel--${layout}` : "consult-popup__panel";
}

function popupBodyClass(promo: boolean, bar: boolean, layout: PromoLayout) {
  if (!promo) return "consult-popup__body";
  return `consult-popup__body consult-popup__body--promo${bar ? " consult-popup__body--bar" : ""}${layout === "compact" ? " consult-popup__body--compact-promo" : ""}`;
}

// Quảng cáo dạng ảnh: cả ảnh là liên kết; ảnh chưa rõ kích thước thì phủ kín khung.
function PopupBanner({ href, image, label, onClick }: { href: string; image: PopupImage; label: string; onClick: () => void }) {
  return <PromoLink className="consult-popup__banner group" href={href} label={label} onClick={onClick}>
    {image.width && image.height
      ? <Image alt="" className="consult-popup__banner-image" height={image.height} sizes={consultPopupImageSizes("image")} src={image.url} width={image.width} />
      : <span className="consult-popup__banner-fallback"><Image alt="" className="object-cover" fill sizes={consultPopupImageSizes("image")} src={image.url} /></span>}
  </PromoLink>;
}

function PopupSuccess({ close, t }: { close: (days: number) => void; t: Translate }) {
  return <div aria-live="polite" className="grid justify-items-center gap-3 py-6 text-center" role="status">
    <CircleCheck aria-hidden="true" className="text-accent-green" size={44} />
    <p className="mb-0 text-h3 font-bold text-ink">{t("consult.receivedTitle")}</p>
    <p className="mb-0 text-body text-muted">{t("consult.receivedText")}</p>
    <button className="button button--secondary mt-2" onClick={() => close(consultPopupSubmittedDays)} type="button">{t("form.close")}</button>
  </div>;
}

function PromoActions({ bar, dismiss, external, href, label, onAction, t }: { bar: boolean; dismiss: () => void; external: boolean; href: string; label: string; onAction: () => void; t: Translate }) {
  return <div className="consult-popup__actions">
    <PromoLink className="button button--primary" href={href} onClick={onAction}>{label}{external ? <ExternalLink aria-hidden="true" size={18} /> : <ArrowRight aria-hidden="true" size={18} />}</PromoLink>
    {bar ? null : <button className="button button--secondary" onClick={dismiss} type="button">{t("consult.later")}</button>}
  </div>;
}

function ConsultForm({ busy, form, message, onSubmit, t }: { busy: boolean; form: ConsultPopupSettings["form"]; message: string; onSubmit: (event: FormEvent<HTMLFormElement>) => void; t: Translate }) {
  const hasNeeds = form.needOptions.length > 0;
  return <form aria-label={t("consult.formLabel")} className="grid gap-4" onSubmit={onSubmit}>
    <Field label={t("form.name")} required><input autoComplete="name" className={inputClassName} enterKeyHint="next" maxLength={180} minLength={2} name="name" placeholder={t("form.namePlaceholder")} required /></Field>
    <Field label={t("form.phone")} required><PhoneInput className={inputClassName} enterKeyHint={hasNeeds ? "next" : "send"} /></Field>
    {hasNeeds ? <Field label={t("form.need")} optional><div className="relative"><select className={`${inputClassName} appearance-none pr-10`} name="need"><option value="">{t("form.needPlaceholder")}</option>{form.needOptions.map(option => <option key={option}>{option}</option>)}</select><ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-muted" size={18} /></div></Field> : null}
    <label aria-hidden="true" className="hidden">Website<input autoComplete="off" name="website" tabIndex={-1} /></label>
    <button className="button button--primary w-full disabled:opacity-60" disabled={busy} type="submit">{busy ? t("form.sending") : form.submitLabel}</button>
    <p className="mb-0 flex items-center gap-1.5 text-caption text-faint"><ShieldCheck aria-hidden="true" size={14} />{t("form.privacy")}</p>
    {message ? <Message role="alert" severity="error" size="small" variant="simple">{message}</Message> : null}
  </form>;
}

function HotlineLine({ hotline, t }: { hotline: string; t: Translate }) {
  return <p className="mb-0 flex flex-wrap items-center gap-x-2 border-t border-line pt-4 text-small text-muted"><Phone aria-hidden="true" size={16} />{t("form.callDirect")} <a className="font-bold text-ink hover:text-brand-700 hover:underline" href={`tel:${hotline.replace(/[^\d+]/g, "")}`}>{hotline}</a></p>;
}

type PopupCopyProps = { description: string | null; descriptionId: string; hotline: string | null; promo: boolean; t: Translate; title: string; titleId: string; actions: ReactNode };

// Tiêu đề, mô tả, nút hoặc biểu mẫu và số gọi trực tiếp (chỉ biểu mẫu tư vấn).
function PopupCopy({ actions, description, descriptionId, hotline, promo, t, title, titleId }: PopupCopyProps) {
  return <>
    {promo ? null : <p className="consult-popup__eyebrow">{t("consult.eyebrow")}</p>}
    <div className={promo ? "consult-popup__promo-copy" : "consult-popup__copy"}>
      <h2 className="mb-0 text-h3 font-bold tracking-tight text-balance text-ink" id={titleId}>{title}</h2>
      {description ? <p className="mb-0 text-body text-muted" id={descriptionId}>{description}</p> : null}
    </div>
    {actions}
    {!promo && hotline ? <HotlineLine hotline={hotline} t={t} /> : null}
  </>;
}

function dialogAria(banner: boolean, modal: boolean, title: string, titleId: string, describedBy: string | undefined) {
  return { "aria-describedby": describedBy, "aria-label": banner ? title : undefined, "aria-labelledby": banner ? undefined : titleId, "aria-modal": modal ? true : undefined };
}

// Hộp thoại chỉ được tải khi popup sắp hiện (xem consult-popup.tsx), nên mã này, biểu mẫu và ảnh không nằm trong JS ban đầu của mọi trang.
function PopupContent({ popup, image, hotline, pathname, close, kind, storageKey }: ConsultPopupDialogProps) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [success, setSuccess] = useState(false);
  const [message, setMessage] = useState("");
  // Biểu mẫu tư vấn hiện ra thì xin mã phiên gửi trước (xem leads.guard.ts).
  useEffect(() => { if (kind === "form") warmLeadToken(); }, [kind]);
  const promo = kind === "promo";
  const copy = promo ? popup.promo : popup.form;
  const repeatDays = copy.repeatDays;
  const dismiss = useCallback(() => close(repeatDays), [close, repeatDays]);
  const { title, description } = copy;
  const layout = consultPopupPromoLayout(popup.promo.layout, image !== null);
  const banner = promo && layout.banner;
  const bar = promo && layout.bar;
  const modal = !bar;
  const showPromoImage = promo && layout.showImage;
  const promoActionLabel = consultPopupPromoPresentation(popup.promo).actionLabel;

  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    if (modal) {
      document.body.style.overflow = "hidden";
      // Điện thoại: đưa con trỏ vào ô nhập sẽ bật bàn phím ngay, che gần hết hộp thoại khách chưa kịp đọc. Chỉ tự focus ô đầu khi có chuột.
      const autofocusField = !promo && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
      if (autofocusField) panel.current?.querySelector<HTMLElement>("input, select")?.focus({ preventScroll: true });
      else panel.current?.focus({ preventScroll: true });
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); dismiss(); return; }
      if (!modal || event.key !== "Tab" || !panel.current) return;
      const items = [...panel.current.querySelectorAll<HTMLElement>(focusable)];
      if (!items.length) return;
      const first = items[0]; const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (modal) {
        document.body.style.overflow = overflow;
        previous?.focus({ preventScroll: true });
      }
    };
  }, [dismiss, modal, promo]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setMessage("");
    const data = Object.fromEntries(new FormData(event.currentTarget).entries());
    const result = await submitLead({ name: String(data.name ?? ""), phone: String(data.phone ?? ""), email: "", need: String(data.need ?? ""), message: `Gửi từ biểu mẫu tư vấn tự hiện · ${pathname}`, website: String(data.website ?? "") }, t, "consult_popup");
    setBusy(false);
    if (result.ok) { setSuccess(true); consultPopupRemember(storageKey, consultPopupSubmittedDays); }
    else setMessage(result.message);
  }

  const href = popup.promo.actionUrl ?? "/";
  const external = isPopupExternalLink(href);
  const openPromo = () => close(repeatDays);
  const actions = promo
    ? <PromoActions bar={bar} dismiss={dismiss} external={external} href={href} label={promoActionLabel} onAction={openPromo} t={t} />
    : <ConsultForm busy={busy} form={popup.form} message={message} onSubmit={submit} t={t} />;
  const content = success ? <PopupSuccess close={close} t={t} /> : <PopupCopy actions={actions} description={description} descriptionId={descriptionId} hotline={hotline} promo={promo} t={t} title={title} titleId={titleId} />;
  return <div className={bar ? "consult-popup consult-popup--bar" : "consult-popup"} onMouseDown={(event) => { if (!bar && event.target === event.currentTarget) dismiss(); }} role="presentation">
    <div {...dialogAria(banner, modal, title, titleId, !banner && description ? descriptionId : undefined)} className={popupPanelClass(banner, promo, popup.promo.layout)} data-layout={promo ? popup.promo.layout : "form"} data-testid="consult-popup-dialog" ref={panel} role="dialog" tabIndex={-1}>
      <button aria-label={t("form.closeDialog")} className={banner ? "consult-popup__close consult-popup__close--float" : "consult-popup__close"} onClick={dismiss} type="button"><X aria-hidden="true" size={20} /></button>
      {banner && image
        ? <PopupBanner href={href} image={image} label={external ? t("consult.openExternal", { title }) : title} onClick={openPromo} />
        : <>
          {showPromoImage && image ? <div className="consult-popup__media"><Image alt={image.alt} className="consult-popup__media-image" fill sizes={consultPopupImageSizes(popup.promo.layout)} src={image.url} /></div> : null}
          <div className={popupBodyClass(promo, bar, popup.promo.layout)}>{content}</div>
        </>}
    </div>
  </div>;
}
