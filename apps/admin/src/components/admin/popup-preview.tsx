"use client";

import { ArrowRight, CircleCheck, ExternalLink, ImageOff, X } from "lucide-react";
import Image from "next/image";
import { useEffect, useState, type ReactNode } from "react";

import { readAdminJson } from "@/lib/admin-api";
import { mediaAssetSchema } from "@iorder/shared/server/media/media.contract";
import { isPopupExternalLink, type ConsultFormSettings, type PromotionPopupSettings } from "@iorder/shared/server/settings/consult-popup.contract";
import { consultPopupPromoLayout, consultPopupPromoPresentation } from "@iorder/shared/server/settings/consult-popup.presentation";
import { uiMessages } from "@iorder/shared/server/translations/ui-messages";

// Mô phỏng cách website hiển thị hộp (consult-popup-dialog.tsx). Việc "ảnh nào hiện, nút nào hiện" dùng chung hàm với website
// nên không lệch; phần màu và cỡ chữ cố ý giữ theo giao diện website (nền trắng, xanh thương hiệu), không theo giao diện CMS.

type PreviewImage = { url: string; width: number | null; height: number | null };
type FetchedImage = { id: string; image: PreviewImage | null };

/** Ảnh của một tệp trong Thư viện; null khi chưa chọn, đang tải hoặc không tải được. */
function usePreviewImage(mediaId: string | null) {
  const [fetched, setFetched] = useState<FetchedImage | null>(null);
  useEffect(() => {
    if (!mediaId) return;
    const controller = new AbortController();
    fetch(`/api/v1/admin/media/${encodeURIComponent(mediaId)}`, { signal: controller.signal })
      .then(async (response) => {
        const payload = await readAdminJson(response);
        const asset = mediaAssetSchema.safeParse(response.ok ? payload?.asset : null);
        setFetched({ id: mediaId, image: asset.success && asset.data.mimeType.startsWith("image/") ? { url: asset.data.url, width: asset.data.width ?? null, height: asset.data.height ?? null } : null });
      })
      .catch(() => { if (!controller.signal.aborted) setFetched({ id: mediaId, image: null }); });
    return () => controller.abort();
  }, [mediaId]);
  return mediaId && fetched?.id === mediaId ? fetched.image : null;
}

export type PreviewDevice = "desktop" | "mobile";
export const previewDevices: Array<{ value: PreviewDevice; label: string }> = [{ value: "desktop", label: "Máy tính" }, { value: "mobile", label: "Điện thoại" }];

function Stage({ bar = false, children, device, kind, label }: { bar?: boolean; children: ReactNode; device: PreviewDevice; kind: "form" | "promo"; label: string }) {
  return <figure className={`popup-preview popup-preview--${kind}`} data-device={device} data-testid="popup-preview">
    <div aria-label={label} className="popup-preview__stage" data-bar={bar ? "true" : "false"} role="img">
      <span aria-hidden="true" className="popup-preview__page"><i /><i /><i /><i /></span>
      {children}
    </div>
  </figure>;
}

const closeButton = <span aria-hidden="true" className="popup-preview__close"><X size={11} /></span>;

function Copy({ description, title }: { description: string | null; title: string }) {
  return <div className="popup-preview__copy"><strong>{title}</strong>{description ? <p>{description}</p> : null}</div>;
}

/** Khung xem trước quảng cáo: trên điện thoại hộp vẫn nằm giữa màn hình, kiểu chia đôi xếp dọc, thanh cuối vẫn ở đáy (như website). */
export function PromotionPreview({ device = "desktop", value }: { value: PromotionPopupSettings; device?: PreviewDevice }) {
  const image = usePreviewImage(value.mediaId);
  const layout = consultPopupPromoLayout(value.layout, image !== null);
  const actionLabel = consultPopupPromoPresentation(value).actionLabel;
  const title = value.title.trim() || "Tiêu đề quảng cáo";
  const description = value.description?.trim() || null;
  const external = value.actionUrl ? isPopupExternalLink(value.actionUrl) : false;
  const label = `Quảng cáo kiểu ${value.layout}: ${title}`;

  if (value.layout === "image") {
    return <Stage device={device} kind="promo" label={label}>
      <div className="popup-preview__banner" style={image?.width && image.height ? { aspectRatio: `${image.width} / ${image.height}` } : undefined}>
        {image ? <Image alt="" className="popup-preview__banner-image" fill sizes="260px" src={image.url} /> : <span className="popup-preview__empty"><ImageOff aria-hidden="true" size={22} />Chọn ảnh quảng cáo để xem trước</span>}
        {closeButton}
      </div>
    </Stage>;
  }

  // Bố cục chia đôi cần ảnh: chưa chọn thì vẫn chừa chỗ và nhắc, để người dùng thấy ngay bố cục thiếu gì.
  const showMedia = layout.showImage || (value.layout === "split" && !image);
  return <Stage bar={layout.bar} device={device} kind="promo" label={label}>
    <div className={`popup-preview__panel popup-preview__panel--${value.layout}`}>
      {closeButton}
      {showMedia ? <div className="popup-preview__media">{image
        ? <Image alt="" className="popup-preview__media-image" fill sizes="200px" src={image.url} />
        : <span className="popup-preview__empty"><ImageOff aria-hidden="true" size={18} />Chưa chọn ảnh</span>}</div> : null}
      <div className="popup-preview__body">
        <Copy description={description} title={title} />
        <div className="popup-preview__actions">
          <span className="popup-preview__button">{actionLabel}{external ? <ExternalLink aria-hidden="true" size={10} /> : <ArrowRight aria-hidden="true" size={10} />}</span>
          {layout.bar ? null : <span className="popup-preview__ghost">Để sau</span>}
        </div>
      </div>
    </div>
  </Stage>;
}

/** Khung xem trước biểu mẫu tư vấn: máy tính là hộp giữa màn hình, điện thoại là tấm trượt từ đáy (như website). */
export function ConsultFormPreview({ device = "desktop", submitted = false, value }: { value: ConsultFormSettings; device?: PreviewDevice; submitted?: boolean }) {
  const title = value.title.trim() || "Tiêu đề biểu mẫu";
  const description = value.description?.trim() || null;
  const needs = value.needOptions.map((option) => option.trim()).filter(Boolean);
  return <Stage device={device} kind="form" label={submitted ? "Lời cảm ơn sau khi gửi biểu mẫu" : `Biểu mẫu tư vấn: ${title}`}>
    <div className="popup-preview__panel popup-preview__panel--form">
      {closeButton}
      {submitted ? <div className="popup-preview__body popup-preview__body--done">
        <CircleCheck aria-hidden="true" size={30} />
        <Copy description={uiMessages["consult.receivedText"]} title={uiMessages["consult.receivedTitle"]} />
        <span className="popup-preview__ghost">{uiMessages["form.close"]}</span>
      </div> : <div className="popup-preview__body">
        <small className="popup-preview__eyebrow">{uiMessages["consult.eyebrow"]}</small>
        <Copy description={description} title={title} />
        <span className="popup-preview__field"><small>{uiMessages["form.name"]}</small><i>Nguyễn Văn A</i></span>
        <span className="popup-preview__field"><small>{uiMessages["form.phone"]}</small><i>09xx xxx xxx</i></span>
        {needs.length ? <span className="popup-preview__field"><small>{uiMessages["form.need"]}</small><i>Chọn nhu cầu <em>({needs.length} lựa chọn)</em></i></span> : null}
        <span className="popup-preview__button popup-preview__button--block">{value.submitLabel.trim() || "Gửi"}</span>
        <small className="popup-preview__note">{uiMessages["form.privacy"]}</small>
      </div>}
    </div>
  </Stage>;
}
