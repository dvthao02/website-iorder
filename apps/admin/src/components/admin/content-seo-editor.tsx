"use client";

import { useId, useRef, type ReactNode } from "react";
import type { ContentSeo, StructuredDataDocument } from "@iorder/shared/server/shared/content-seo";
import { MediaPicker } from "./media-picker";
import { AdminButton } from "./ui/admin-button";
import { AdminFaqEditor } from "./ui/admin-list-editor";
import { AdminFormField } from "./ui/admin-form-field";

function SeoTextField({ label, value, onChange, multiline = false, maxLength = 2000, url = false, hint }: { label: string; value?: string; onChange: (value: string) => void; multiline?: boolean; maxLength?: number; url?: boolean; hint?: string }) {
  const id = useId();
  return <AdminFormField hint={hint} id={id} label={label}>{multiline ? <textarea id={id} maxLength={maxLength} onChange={event => onChange(event.target.value)} value={value ?? ""} /> : <input id={id} maxLength={maxLength} onChange={event => onChange(event.target.value)} type={url ? "url" : "text"} value={value ?? ""} />}</AdminFormField>;
}

type RobotsKey = "index" | "follow" | "sitemap" | "breadcrumbs";

function RobotsChoice({ label, hint, yes, no, value, onChange }: { label: string; hint?: string; yes: string; no: string; value: boolean | undefined; onChange: (value: boolean | undefined) => void }) {
  const id = useId();
  return <AdminFormField hint={hint} id={id} label={label}><select id={id} onChange={event => onChange(event.target.value === "inherit" ? undefined : event.target.value === "yes")} value={value === undefined ? "inherit" : value ? "yes" : "no"}><option value="inherit">Theo cấu hình mặc định</option><option value="yes">{yes}</option><option value="no">{no}</option></select></AdminFormField>;
}

type SocialShareProps = { description: string; disabled: boolean; set: (patch: Partial<ContentSeo>) => void; title: string; track: (key: string, pending: boolean) => void; value: ContentSeo };

// Ảnh và chữ khi chia sẻ lên mạng xã hội (Facebook/Zalo, riêng Twitter/X không bắt buộc); để trống thì lấy tiêu đề, mô tả SEO.
function SocialSharePanel({ description, disabled, set, title, track, value }: SocialShareProps) {
  return <details className="admin-post-editor__panel"><summary><strong>Ảnh và chữ khi chia sẻ lên Facebook, Zalo</strong></summary><div className="admin-post-editor__panel-body">
    <SeoTextField hint="Để trống thì dùng tiêu đề, mô tả SEO và ảnh bìa hiện có." label="Tiêu đề chia sẻ Facebook/Zalo" value={value.openGraph?.title} maxLength={220} onChange={next => set({ openGraph: { ...value.openGraph, title: next } })} />
    <SeoTextField label="Mô tả chia sẻ Facebook/Zalo" value={value.openGraph?.description} multiline onChange={next => set({ openGraph: { ...value.openGraph, description: next } })} />
    <MediaPicker compact disabled={disabled} social label="Ảnh chia sẻ Facebook/Zalo" onChange={imageMediaId => set({ openGraph: { ...value.openGraph, imageMediaId } })} onUploadingChange={pending => track("og", pending)} value={value.openGraph?.imageMediaId ?? null} />
    <div aria-label="Xem trước chia sẻ" className="admin-content-section"><small className="admin-help">Khi chia sẻ sẽ hiện</small><strong>{value.openGraph?.title || title}</strong><p>{value.openGraph?.description || description}</p></div>
    <details className="admin-seo__checks"><summary>Đặt riêng cho Twitter/X (không bắt buộc)</summary><div className="grid gap-3 pt-3">
      <SeoTextField label="Tiêu đề chia sẻ Twitter/X" value={value.twitter?.title} maxLength={220} onChange={next => set({ twitter: { ...value.twitter, title: next } })} />
      <SeoTextField label="Mô tả chia sẻ Twitter/X" value={value.twitter?.description} multiline onChange={next => set({ twitter: { ...value.twitter, description: next } })} />
      <label className="admin-field">Kiểu thẻ Twitter/X<select value={value.twitter?.card ?? "summary_large_image"} onChange={event => set({ twitter: { ...value.twitter, card: event.target.value as "summary" | "summary_large_image" } })}><option value="summary_large_image">Ảnh lớn</option><option value="summary">Tóm tắt</option></select></label>
      <MediaPicker compact disabled={disabled} social label="Ảnh chia sẻ Twitter/X" onChange={imageMediaId => set({ twitter: { ...value.twitter, imageMediaId } })} onUploadingChange={pending => track("twitter", pending)} value={value.twitter?.imageMediaId ?? null} />
    </div></details>
  </div></details>;
}

/** SEO mở rộng độc lập với Rich Text/Page Builder; dùng chung cho pages, posts và offerings. */
export function ContentSeoEditor({ value, onChange, title, description, disabled = false, onUploadingChange, children }: { value: ContentSeo; onChange: (value: ContentSeo) => void; title: string; description: string; disabled?: boolean; onUploadingChange?: (pending: boolean) => void; /** Ô kỹ thuật riêng của từng loại nội dung, nằm trong "Nâng cao". */ children?: ReactNode }) {
  const uploads = useRef(new Set<string>());
  const track = (key: string, pending: boolean) => { if (pending) uploads.current.add(key); else uploads.current.delete(key); onUploadingChange?.(uploads.current.size > 0); };
  const set = (patch: Partial<ContentSeo>) => onChange({ ...value, ...patch });
  const documents = value.structuredData ?? [];
  const setDocument = (index: number, patch: Partial<StructuredDataDocument>) => set({ structuredData: documents.map((document, current) => current === index ? { ...document, ...patch } : document) });
  const schemaModeId = useId();
  const robotsChoice = (key: RobotsKey, label: string, yes: string, no: string, hint?: string) => <RobotsChoice hint={hint} label={label} no={no} onChange={choice => set({ [key]: choice })} value={value[key]} yes={yes} />;
  return <fieldset className="grid min-w-0 gap-4" disabled={disabled}>
    <legend className="sr-only">Thiết lập SEO mở rộng</legend>
    <SocialSharePanel description={description} disabled={disabled} set={set} title={title} track={track} value={value} />
    <details className="admin-post-editor__panel"><summary><span><strong>Nâng cao</strong><small>Ẩn khỏi Google, sitemap, dữ liệu cấu trúc. Bình thường không cần đổi.</small></span></summary><div className="admin-post-editor__panel-body">
      <div className="admin-form-grid">{robotsChoice("index", "Cho phép xuất hiện trên công cụ tìm kiếm", "Cho phép (index)", "Không cho phép (noindex)", "Trang noindex tự loại khỏi sitemap. Cấu hình ngăn lập chỉ mục của toàn website luôn được ưu tiên.")}{robotsChoice("follow", "Cho phép theo liên kết trong trang", "Cho phép (follow)", "Không cho phép (nofollow)")}{robotsChoice("sitemap", "Đưa vào sitemap XML", "Có", "Không", "Trang noindex tự loại khỏi sitemap dù chọn Có.")}{robotsChoice("breadcrumbs", "Dữ liệu đường dẫn phân cấp", "Có", "Không")}</div>
      {children}
      <AdminFormField hint="Thiết lập qua các trường bên dưới; hệ thống tự tạo JSON-LD hợp lệ. Chỉ khai báo thông tin có thật và hiển thị trên trang." id={schemaModeId} label="Cách tạo dữ liệu cấu trúc"><select id={schemaModeId} value={value.structuredData === undefined ? "auto" : documents.length ? "custom" : "none"} onChange={event => set({ structuredData: event.target.value === "auto" ? undefined : event.target.value === "none" ? [] : [{ type: "WebPage" }] })}><option value="auto">Tự động theo loại trang</option><option value="custom">Thiết lập riêng</option><option value="none">Không thêm schema nội dung</option></select></AdminFormField>
      {documents.map((document, index) => <details className="admin-post-editor__panel" key={index} open={index === 0}><summary><strong>{index + 1}. {document.type}</strong></summary><div className="admin-post-editor__panel-body">
        <label className="admin-field">Loại schema<select onChange={event => setDocument(index, { type: event.target.value as StructuredDataDocument["type"] })} value={document.type}>{["WebPage", "Article", "Service", "Product", "Organization", "FAQPage"].map(type => <option key={type}>{type}</option>)}</select></label>
        <SeoTextField label="Tên hoặc tiêu đề schema" value={document.name} maxLength={220} onChange={name => setDocument(index, { name })} />
        <SeoTextField label="Mô tả schema" value={document.description} multiline onChange={description => setDocument(index, { description })} />
        <SeoTextField label="Địa chỉ schema (tùy chọn)" value={document.url} url onChange={url => setDocument(index, { url: url || undefined })} />
        <MediaPicker compact disabled={disabled} social label="Ảnh schema" value={document.imageMediaId ?? null} onChange={imageMediaId => setDocument(index, { imageMediaId })} onUploadingChange={pending => track(`schema-${index}`, pending)} />
        {document.type === "Article" ? <SeoTextField label="Tác giả" value={document.author} maxLength={180} onChange={author => setDocument(index, { author })} /> : null}
        {document.type === "Product" ? <><SeoTextField label="Thương hiệu" value={document.brand} maxLength={180} onChange={brand => setDocument(index, { brand })} /><SeoTextField label="Mã sản phẩm" value={document.sku} maxLength={120} onChange={sku => setDocument(index, { sku })} /><label className="admin-field">Giá công khai (tùy chọn)<input min={0} type="number" value={document.price ?? ""} onChange={event => setDocument(index, { price: event.target.value === "" ? undefined : Number(event.target.value), currency: document.currency ?? "VND" })} /></label><label className="admin-field">Đơn vị tiền tệ<select value={document.currency ?? "VND"} onChange={event => setDocument(index, { currency: event.target.value })}><option>VND</option><option>USD</option></select></label></> : null}
        {document.type === "FAQPage" ? <AdminFaqEditor items={document.questions ?? []} maxItems={50} onChange={questions => setDocument(index, { questions })} /> : null}
        <div className="flex flex-wrap gap-2"><AdminButton disabled={index === 0} onClick={() => { const next = [...documents]; [next[index - 1], next[index]] = [next[index], next[index - 1]]; set({ structuredData: next }); }} size="sm" variant="secondary">Đưa lên</AdminButton><AdminButton onClick={() => set({ structuredData: documents.filter((_, current) => current !== index) })} size="sm" variant="danger">Xóa schema</AdminButton></div>
      </div></details>)}
      {value.structuredData !== undefined && documents.length > 0 && documents.length < 10 ? <AdminButton className="justify-self-start" onClick={() => set({ structuredData: [...documents, { type: "WebPage" }] })} size="sm" variant="secondary">Thêm schema</AdminButton> : null}
    </div></details>
  </fieldset>;
}
