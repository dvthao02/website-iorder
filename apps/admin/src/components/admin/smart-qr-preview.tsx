"use client";

import { Copy, Download, ExternalLink } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { mediaAssetSchema } from "@iorder/shared/server/media/media.contract";
import { smartQrColorProblem, smartQrPublicPath, smartQrRecommendedMargin, type SmartQrStyle } from "@iorder/shared/server/smart-qr/smart-qr.contract";
import { requestAdminJson } from "@/lib/admin-api";
import { downloadBlob, drawSmartQrSvg, logoDataUrl, smartQrPng, svgDataUrl } from "@/lib/smart-qr-image";
import { hostnameOf, isLocalNetworkHostname } from "@/lib/website-origin";

import { AdminButton } from "./ui/admin-button";
import { AdminNotice, useAdminToast } from "./ui/admin-feedback";
import { usePublicSiteUrl, useWebsiteUrl } from "./website-origin-context";

/** Sao chép địa chỉ trong mã QR; dùng chung ở danh sách và màn sửa. */
export function useCopySmartQrLink() {
  const publicUrl = usePublicSiteUrl();
  const { show } = useAdminToast();
  return async (slug: string) => {
    const url = publicUrl(smartQrPublicPath(slug));
    try { await navigator.clipboard.writeText(url); show(`Đã sao chép ${url}.`, "success"); }
    catch { show(`Không sao chép tự động được. Hãy sao chép thủ công: ${url}.`, "warning"); }
  };
}

type LogoState = { id: string; data: string | null; failed: boolean };

/** Ảnh logo đã chọn ở dạng nhúng được. `pending` khi đang tải, để không cho tải về một mã thiếu logo. */
function useLogo(mediaId: string | null) {
  const [loaded, setLoaded] = useState<LogoState | null>(null);
  useEffect(() => {
    if (!mediaId) return;
    let current = true;
    const finish = (data: string | null) => { if (current) setLoaded({ id: mediaId, data, failed: data === null }); };
    void requestAdminJson(`/api/v1/admin/media/${mediaId}`, "GET", undefined, "Không tải được ảnh logo.")
      .then((payload) => logoDataUrl(mediaAssetSchema.parse((payload as { asset?: unknown }).asset).url))
      .then(finish, () => finish(null));
    return () => { current = false; };
  }, [mediaId]);
  if (!mediaId) return { data: null, pending: false, failed: false };
  return loaded?.id === mediaId ? { data: loaded.data, pending: false, failed: loaded.failed } : { data: null, pending: true, failed: false };
}

function styleWarning(style: SmartQrStyle) {
  return smartQrColorProblem(style.foreground, style.background)
    ?? (style.margin < smartQrRecommendedMargin ? `Khoảng trắng dưới ${smartQrRecommendedMargin} ô chỉ quét tốt khi mã đặt trên nền sáng, trống. Nên để từ ${smartQrRecommendedMargin} ô trở lên.` : null);
}

type PreviewProps = { slug: string; name: string; style: SmartQrStyle; logoMediaId: string | null; /** Mã đã có trong CMS: chưa lưu thì quét chưa mở được nên chưa cho tải. */ isSaved: boolean; isEnabled: boolean };

export function SmartQrPreview({ slug, name, style, logoMediaId, isSaved, isEnabled }: PreviewProps) {
  const publicUrl = usePublicSiteUrl();
  const websiteUrl = useWebsiteUrl();
  const copy = useCopySmartQrLink();
  const { show } = useAdminToast();
  const [busy, setBusy] = useState(false);
  const logo = useLogo(logoMediaId);
  const url = publicUrl(smartQrPublicPath(slug || "ten-ma"));
  const { size, margin, foreground, background } = style;
  const svg = useMemo(() => drawSmartQrSvg({ url, style: { size, margin, foreground, background }, logo: logo.data, title: name || slug }), [url, size, margin, foreground, background, logo.data, name, slug]);
  const isLocal = isLocalNetworkHostname(hostnameOf(new URL(url).host));
  const warning = styleWarning(style);
  const blocked = !isSaved || logo.pending || logo.failed || busy;

  async function download(kind: "png" | "svg") {
    setBusy(true);
    try {
      const blob = kind === "svg" ? new Blob([svg], { type: "image/svg+xml" }) : await smartQrPng({ url, style, logo: logo.data, title: name });
      downloadBlob(blob, `qr-${slug}.${kind}`);
      show(`Đã tải ${kind.toUpperCase()}. Đổi link đích sau này không cần tải hay in lại mã.`, "success");
    } catch (error) {
      show(error instanceof Error ? error.message : "Không tạo được ảnh mã QR.", "error");
    } finally { setBusy(false); }
  }

  return <aside aria-label="Xem trước mã QR" className="admin-smart-qr__preview">
    {/* Ảnh sinh trong trình duyệt (data:), next/image không xử lý loại này. */}
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img alt={slug ? `Mã QR mở ${url}` : "Mã QR mẫu"} className="admin-smart-qr__image" data-draft={slug ? undefined : ""} src={svgDataUrl(svg)} />
    <p className="admin-smart-qr__url" translate="no">{url}</p>
    {isSaved ? <div className="admin-smart-qr__buttons">
      <AdminButton disabled={blocked} leadingIcon={<Download aria-hidden="true" size={16} />} onClick={() => void download("png")}>Tải PNG</AdminButton>
      <AdminButton disabled={blocked} leadingIcon={<Download aria-hidden="true" size={16} />} onClick={() => void download("svg")} variant="secondary">Tải SVG</AdminButton>
      <AdminButton leadingIcon={<Copy aria-hidden="true" size={16} />} onClick={() => void copy(slug)} variant="secondary">Sao chép link</AdminButton>
      <AdminButton href={websiteUrl(smartQrPublicPath(slug))} leadingIcon={<ExternalLink aria-hidden="true" size={16} />} rel="noopener" target="_blank" variant="secondary">Mở thử</AdminButton>
    </div> : <p className="admin-smart-qr__note">Lưu mã để tải ảnh và sao chép link.</p>}
    {logo.failed ? <AdminNotice tone="error">Không tải được ảnh logo. Hãy chọn ảnh khác hoặc bỏ logo.</AdminNotice> : null}
    {warning ? <AdminNotice tone="warning">{warning}</AdminNotice> : null}
    {isSaved && !isEnabled ? <AdminNotice tone="warning">Mã đang tắt: người quét sẽ thấy trang báo mã ngừng hoạt động.</AdminNotice> : null}
    {isLocal ? <AdminNotice tone="warning">Địa chỉ website đang là máy nội bộ nên mã này chỉ dùng thử. Đặt tên miền ở Tên miền & SEO trước khi in.</AdminNotice> : null}
  </aside>;
}
