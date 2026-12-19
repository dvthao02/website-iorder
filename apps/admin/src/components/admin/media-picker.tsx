"use client";

import { adminApiError, readAdminJson, requestAdmin } from "@/lib/admin-api";
import { FolderOpen, LoaderCircle, Upload, ZoomIn } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState, type DragEvent, type PointerEvent, type ReactNode } from "react";

import type { MediaAsset, MediaUsage } from "@iorder/shared/server/media/media.contract";
import { mediaAssetSchema, mediaListResponseSchema, mediaUsageSchema } from "@iorder/shared/server/media/media.contract";
import { AdminButton } from "./ui/admin-button";
import { AdminFileIcon, fileKindOf } from "./ui/admin-file-icon";
import { AdminHelpTip } from "./ui/admin-help-tip";
import { AdminImageLightbox } from "./ui/admin-image-lightbox";
import { mergeMediaAssets } from "./ui/merge-media-assets";
import { isSelectableMediaType } from "./ui/media-selection-policy";
import { documentMediaAccept, documentMediaFormats, imageMediaAccept, imageMediaFormats, socialImageMediaAccept, socialImageMediaFormats } from "@iorder/shared/server/media/media-types";
import { AdminSelect } from "./ui/admin-select";

type MediaPickerProps = {
  disabled?: boolean;
  files?: boolean;
  /** Ảnh bìa, ảnh chia sẻ, ảnh đại diện: chỉ PNG/JPEG/WebP (mạng xã hội và Google không hiện SVG/AVIF). Mặc định nhận mọi định dạng ảnh web. */
  social?: boolean;
  /** Tiêu đề và gợi ý riêng cho từng chỗ dùng (mặc định: "Ảnh bìa"/"Tệp tải xuống"). */
  label?: string;
  hint?: string;
  /** Ảnh đã chọn hiện thu nhỏ theo tỉ lệ chia sẻ 1200×630 (ảnh bìa bài viết…), rê chuột hoặc bấm để xem lớn; nút "Tải ảnh khác"/"Bỏ ảnh" thay cho khung tải lên. */
  preview?: boolean;
  /** Nằm trong một mục danh sách đã có tên (ListItem): tiêu đề chỉ cho trình đọc màn hình, gợi ý riêng (nếu có) vẫn hiện. */
  compact?: boolean;
  onChange: (id: string | null) => void;
  onUploaded?: (asset: MediaAsset) => Promise<void> | void;
  onUploadingChange?: (pending: boolean) => void;
  value: string | null;
};

// Ảnh đã chọn mà chưa có mô tả: hỏi ngay tại chỗ (một ô, một nút) thay vì bắt người dùng sang Thư viện media. Mô tả lưu vào ảnh
// trong thư viện nên mọi nơi dùng ảnh này đều có; không lưu thì website tự lấy tiêu đề làm mô tả dự phòng.
function MediaAltPrompt({ asset, disabled, onSaved }: { asset: MediaAsset; disabled: boolean; onSaved: (asset: MediaAsset) => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  async function save() {
    const altText = text.trim();
    if (!altText || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch(`/api/v1/admin/media/${asset.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ altText, caption: asset.caption ?? null, expectedVersion: asset.version }) });
      const payload = await readAdminJson(response);
      if (!response.ok) throw adminApiError(payload, "Không lưu được mô tả ảnh.");
      const parsed = mediaAssetSchema.safeParse(payload.asset);
      if (!parsed.success || parsed.data.id !== asset.id) throw new Error("Phản hồi lưu mô tả ảnh không hợp lệ.");
      onSaved(parsed.data);
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : "Không kết nối được máy chủ.");
    } finally {
      setBusy(false);
    }
  }
  return <div className="admin-field">
    <div className="admin-label-row"><label htmlFor={`media-alt-${asset.id}`}>Mô tả ảnh</label><AdminHelpTip label="Giải thích: Mô tả ảnh">Giúp Google hiểu ảnh và người khiếm thị. Bỏ trống thì website tự lấy tiêu đề làm mô tả.</AdminHelpTip></div>
    <div className="flex flex-wrap items-center gap-2">
      <input className="admin-input min-w-0 flex-1" disabled={disabled || busy} id={`media-alt-${asset.id}`} maxLength={500} onChange={event => setText(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void save(); } }} placeholder="Ví dụ: Máy in hóa đơn nhiệt iOrder IOD86" value={text} />
      <AdminButton disabled={disabled || busy || !text.trim()} onClick={() => void save()} size="sm" variant="secondary">{busy ? "Đang lưu…" : "Lưu mô tả"}</AdminButton>
    </div>
    {message ? <p className="media-picker__error" role="alert">{message}</p> : null}
  </div>;
}

type DropTarget = { onDragOver: (event: DragEvent<HTMLElement>) => void; onDragLeave: () => void; onDrop: (event: DragEvent<HTMLElement>) => void };
type UsageResult = { id: string; items: MediaUsage[]; error?: string } | null;
type MetadataResult = { id: string; error?: string } | null;

// Chữ khác nhau giữa trường tệp tải xuống và trường ảnh: tra bảng thay vì rẽ nhánh ở từng chỗ.
const pickerWords = {
  files: { label: "Tệp tải xuống", upload: "Kéo tệp vào đây hoặc bấm để chọn", another: "Tải tệp khác", remove: "Bỏ tệp", search: "Tìm tệp", unit: "tệp" },
  images: { label: "Ảnh bìa", upload: "Kéo ảnh vào đây hoặc bấm để chọn", another: "Tải ảnh khác", remove: "Bỏ ảnh", search: "Tìm ảnh", unit: "ảnh" },
};
type PickerWords = (typeof pickerWords)["files"];
const fileTypeLabels: Record<string, string> = { "application/pdf": "Tài liệu PDF", "application/zip": "Tệp ZIP" };

const errorText = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;

/** Tải tệp lên thư viện; trả null khi đã hủy (rời màn), ném lỗi dễ hiểu khi máy chủ từ chối hoặc tệp sai định dạng cho trường. */
async function uploadMediaFile(file: File, signal: AbortSignal, files: boolean, social: boolean) {
  const body = new FormData();
  body.set("file", file);
  const payload = await requestAdmin("/api/v1/admin/media", { method: "POST", body, signal }, "Không thể tải tệp lên.") as { asset?: MediaAsset } | null;
  if (signal.aborted) return null;
  if (!payload?.asset) throw adminApiError(payload, "Không thể tải tệp lên.");
  const parsed = mediaAssetSchema.safeParse(payload.asset);
  if (!parsed.success) throw new Error("Máy chủ đã nhận tệp nhưng phản hồi không hợp lệ. Hãy kiểm tra thư viện trước khi tải lại để tránh trùng tệp.");
  if (!isSelectableMediaType(parsed.data.mimeType, files, social)) throw new Error("Tệp đã tải lên thư viện nhưng không đúng định dạng cho trường này. Hãy kiểm tra thư viện và chọn tệp phù hợp.");
  return parsed.data;
}

const dropClass = (base: string, dragging: boolean) => dragging ? `${base} ${base}--drop` : base;
const isImage = (asset: MediaAsset) => asset.mimeType.startsWith("image/");
const fileTypeLabel = (asset: MediaAsset) => fileTypeLabels[asset.mimeType] ?? (isImage(asset) ? "Ảnh đã chọn" : "Tệp đã chọn");

function pickerOptions(props: MediaPickerProps) {
  return { ...props, disabled: props.disabled ?? false, files: props.files ?? false, social: props.social ?? false, preview: props.preview ?? false, compact: props.compact ?? false };
}

function acceptFor(files: boolean, social: boolean) {
  if (files) return documentMediaAccept;
  return social ? socialImageMediaAccept : imageMediaAccept;
}

function formatsFor(files: boolean, social: boolean) {
  if (files) return `${documentMediaFormats}, tối đa 20 MB`;
  return `${social ? socialImageMediaFormats : imageMediaFormats} · tối đa 20 MB`;
}

function uploadTitle(isUploading: boolean, dragging: boolean, words: PickerWords) {
  if (isUploading) return "Đang tải tệp lên…";
  return dragging ? "Thả tệp để tải lên" : words.upload;
}

function uploadNote({ files, hint, compact, formats }: { files: boolean; hint?: string; compact: boolean; formats: string }) {
  if (files) return "Tệp mới sẽ được gắn và lưu ngay vào mục này.";
  return hint || compact ? formats : "Tải trực tiếp từ máy tính của bạn.";
}

/** Nơi dùng tệp đang chọn (null khi chưa có hoặc lỗi) và lỗi kiểm tra, chỉ tính kết quả của đúng tệp đang chọn. */
function usageOf(result: UsageResult, value: string | null) {
  const current = result?.id === value ? result : null;
  return { usage: current && !current.error ? current.items : null, usageError: current?.error };
}

/** Ảnh đã chọn còn thiếu mô tả thì hỏi ngay tại chỗ; tệp tải xuống không cần. */
function altPromptAsset(selected: MediaAsset | undefined, files: boolean) {
  if (!selected || files) return null;
  return isImage(selected) && !selected.altText ? selected : null;
}

function PickerHeading({ compact, label, hint, formats }: { compact: boolean; label: string; hint?: string; formats: string }) {
  if (compact) return <><h3 className="sr-only">{label}</h3>{hint ? <AdminHelpTip className="admin-help-tip--corner" label={`Giải thích: ${label}`}>{hint}</AdminHelpTip> : null}</>;
  return <div className="media-picker__heading"><div className="admin-label-row"><h3>{label}</h3><AdminHelpTip label={`Giải thích: ${label}`}>{hint ?? formats}</AdminHelpTip></div></div>;
}

function SelectedPreview({ selected, thumbnail, dragging, dropTarget, viewer, onOpen, onPeekStart, onPeekStop, onClose }: { selected: MediaAsset; thumbnail: ReactNode; dragging: boolean; dropTarget: DropTarget; viewer: "peek" | "open" | null; onOpen: () => void; onPeekStart: (event: PointerEvent<HTMLElement>) => void; onPeekStop: () => void; onClose: () => void }) {
  return <>
    <div className={dropClass("media-picker__file", dragging)} {...dropTarget}>
      <button aria-label={`Xem lớn ảnh ${selected.originalName}`} className="media-picker__peek" onClick={onOpen} onPointerEnter={onPeekStart} onPointerLeave={onPeekStop} title="Rê chuột hoặc bấm để xem lớn" type="button">{thumbnail}<ZoomIn aria-hidden="true" size={14} /></button>
      <span><strong>{selected.originalName}</strong></span>
      <button className="media-picker__view" onClick={onOpen} type="button">Xem ảnh</button>
    </div>
    <AdminImageLightbox alt={selected.altText ?? ""} caption={selected.originalName} mode={viewer} onClose={onClose} src={selected.url} />
  </>;
}

function UploadBox({ busy, isUploading, dragging, dropTarget, words, note, onPick }: { busy: boolean; isUploading: boolean; dragging: boolean; dropTarget: DropTarget; words: PickerWords; note: string; onPick: () => void }) {
  return <button className={dropClass("media-picker__upload", dragging)} disabled={busy} onClick={onPick} type="button" {...dropTarget}>
    {isUploading ? <LoaderCircle aria-hidden="true" className="animate-spin" size={20} /> : <Upload aria-hidden="true" size={20} />}
    <span><strong>{uploadTitle(isUploading, dragging, words)}</strong><small>{note}</small></span>
  </button>;
}

function SelectedFileRow({ selected, thumbnail, dragging, dropTarget }: { selected: MediaAsset; thumbnail: ReactNode; dragging: boolean; dropTarget: DropTarget }) {
  return <div className={dropClass("media-picker__file", dragging)} {...dropTarget}><span className="media-picker__file-icon">{thumbnail ?? <AdminFileIcon kind={fileKindOf(selected.mimeType)} />}</span><span><strong>{selected.originalName}</strong><small>{fileTypeLabel(selected)}</small></span><a href={selected.url} rel="noreferrer" target="_blank">Mở tệp</a></div>;
}

function LibraryActions({ value, busy, isUploading, isLibraryOpen, words, onPick, onToggle, onRemove }: { value: string | null; busy: boolean; isUploading: boolean; isLibraryOpen: boolean; words: PickerWords; onPick: () => void; onToggle: () => void; onRemove: () => void }) {
  return <div className="media-picker__library">{value ? <button disabled={busy} onClick={onPick} type="button"><Upload aria-hidden="true" size={16} />{isUploading ? "Đang tải…" : words.another}</button> : null}<button aria-expanded={isLibraryOpen} disabled={busy} onClick={onToggle} type="button"><FolderOpen aria-hidden="true" size={16} />{isLibraryOpen ? "Đóng thư viện" : "Chọn từ thư viện"}</button>{value ? <button disabled={busy} onClick={onRemove} type="button">{words.remove}</button> : null}</div>;
}

type LibraryView = { value: string | null; selected?: MediaAsset; assets: MediaAsset[]; locked: boolean; loaded: boolean; onPick: (id: string | null) => void };

function LibraryFileSelect({ value, selected, assets, locked, onPick }: LibraryView) {
  const missing = value && !assets.some(asset => asset.id === value);
  return <label className="media-picker__library-select">Tệp đã tải lên trước đó<AdminSelect disabled={locked} onChange={(event) => onPick(event.target.value || null)} value={value ?? ""}>
    <option value="">Chưa chọn tệp</option>
    {missing ? <option value={value}>{selected?.originalName ?? "Tệp đang liên kết"} (đang chọn)</option> : null}
    {assets.map(asset => <option key={asset.id} value={asset.id}>{asset.originalName}</option>)}
  </AdminSelect></label>;
}

function LibraryImageGrid({ value, assets, locked, loaded, onPick }: LibraryView) {
  return <div aria-label="Ảnh trong thư viện" className="media-picker__grid" role="listbox">
    {assets.map(asset => <button aria-label={asset.originalName} aria-selected={asset.id === value} className={asset.id === value ? "media-picker__thumb media-picker__thumb--selected" : "media-picker__thumb"} disabled={locked} key={asset.id} onClick={() => onPick(asset.id)} role="option" title={asset.originalName} type="button">
      <Image alt="" height={96} src={asset.url} width={128} />
      <span>{asset.originalName}</span>
    </button>)}
    {loaded && !assets.length ? <p className="admin-help">Không có ảnh phù hợp.</p> : null}
  </div>;
}

function LibraryPager({ page, pages, total, loaded, locked, unit, onPage }: { page: number; pages: number; total: number; loaded: boolean; locked: boolean; unit: string; onPage: (step: number) => void }) {
  const paged = pages > 1;
  const summary = loaded ? `${total} ${unit}${paged ? ` · Trang ${page}/${pages}` : ""}` : "Đang tải kết quả…";
  return <div className="flex flex-wrap items-center gap-3">
    {paged ? <button disabled={locked || page <= 1} onClick={() => onPage(-1)} type="button">Trang trước</button> : null}
    <span className="admin-help" role="status">{summary}</span>
    {paged ? <button disabled={locked || page >= pages} onClick={() => onPage(1)} type="button">Trang sau</button> : null}
  </div>;
}

function UsageLine({ value, usage }: { value: string | null; usage: MediaUsage[] | null }) {
  if (!value || !usage?.length) return null;
  return <p className="media-picker__usage" title={usage.map((item) => `${item.location}: ${item.label}`).join("\n")}>Đang dùng tại {usage.length} vị trí: {usage.slice(0, 2).map((item) => item.label).join(", ")}{usage.length > 2 ? "…" : ""}</p>;
}

function MetadataStatus({ value, result, busy, onRetry }: { value: string | null; result: MetadataResult; busy: boolean; onRetry: () => void }) {
  if (!value) return null;
  if (result?.id !== value) return <p role="status">Đang tải thông tin tệp đang chọn…</p>;
  return result.error ? <div role="alert"><p className="media-picker__error">{result.error}</p><button disabled={busy} onClick={onRetry} type="button">Thử tải lại thông tin tệp</button></div> : null;
}

function LibraryStatus({ open, error, loaded, disabled, onRetry }: { open: boolean; error: string; loaded: boolean; disabled: boolean; onRetry: () => void }) {
  if (!open) return null;
  if (error) return <div role="alert"><p className="media-picker__error">{error}</p><button disabled={disabled} onClick={onRetry} type="button">Thử tải lại thư viện</button></div>;
  return loaded ? null : <p role="status">Đang tải thư viện tệp…</p>;
}

export function MediaPicker(props: MediaPickerProps) {
  const { disabled, value, onChange, files, social, onUploaded, onUploadingChange, label: customLabel, hint, preview, compact } = pickerOptions(props);
  const inputRef = useRef<HTMLInputElement>(null);
  const uploading = useRef(false);
  const uploadController = useRef<AbortController | null>(null);
  const uploadingCallback = useRef(onUploadingChange);
  const attachment = useRef({ onChange, onUploaded, value, files });
  useEffect(() => { attachment.current = { onChange, onUploaded, value, files }; }, [onChange, onUploaded, value, files]);
  useEffect(() => { uploadingCallback.current = onUploadingChange; }, [onUploadingChange]);
  useEffect(() => () => {
    uploadController.current?.abort();
    if (uploading.current) uploadingCallback.current?.(false);
  }, []);
  const [assets, setAssets] = useState<MediaAsset[]>([]);
  const [error, setError] = useState("");
  const [isLibraryOpen, setIsLibraryOpen] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [libraryError, setLibraryError] = useState("");
  const [libraryAttempt, setLibraryAttempt] = useState(0);
  const [libraryPage, setLibraryPage] = useState(1);
  const [libraryQuery, setLibraryQuery] = useState("");
  const [searchDraft, setSearchDraft] = useState("");
  const [viewer, setViewer] = useState<"peek" | "open" | null>(null);
  const peekTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (peekTimer.current) clearTimeout(peekTimer.current); }, []);
  useEffect(() => {
    const timer = setTimeout(() => { if (searchDraft !== libraryQuery) { setLoaded(false); setLibraryError(""); setLibraryQuery(searchDraft); setLibraryPage(1); } }, 300);
    return () => clearTimeout(timer);
  }, [searchDraft, libraryQuery]);
  const [libraryAssets, setLibraryAssets] = useState<MediaAsset[]>([]);
  const [libraryTotal, setLibraryTotal] = useState(0);
  const [libraryPages, setLibraryPages] = useState(1);
  const [metadataResult, setMetadataResult] = useState<{ id: string; error?: string } | null>(null);
  const [usageResult, setUsageResult] = useState<{ id: string; items: MediaUsage[]; error?: string } | null>(null);

  useEffect(() => {
    if (!value) return;
    const controller = new AbortController();
    fetch(`/api/v1/admin/media/${encodeURIComponent(value)}`, { signal: controller.signal }).then(async response => {
      const payload = await readAdminJson(response);
      if (!response.ok) throw adminApiError(payload, "Không tải được thông tin tệp đang chọn.");
      const parsed = mediaAssetSchema.safeParse(payload.asset);
      if (!parsed.success || parsed.data.id !== value) throw new Error("Thông tin tệp đang chọn không hợp lệ.");
      if (!isSelectableMediaType(parsed.data.mimeType, files, social)) throw new Error("Tệp đang chọn không đúng định dạng cho trường này. Vui lòng chọn lại tệp phù hợp.");
      if (controller.signal.aborted) return;
      setAssets(current => mergeMediaAssets(current, [parsed.data]).slice(-26));
      setMetadataResult({ id: value });
    }).catch(error => {
      if (!controller.signal.aborted) setMetadataResult({ id: value, error: error instanceof Error ? error.message : "Không tải được thông tin tệp đang chọn." });
    });
    return () => controller.abort();
  }, [value, files, social, libraryAttempt]);

  useEffect(() => {
    if (!isLibraryOpen) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ page: String(libraryPage), pageSize: "25", query: libraryQuery, type: files ? "documents" : "images" });
    fetch(`/api/v1/admin/media?${params}`, { signal: controller.signal }).then(async (response) => {
      const payload = await readAdminJson(response);
      if (!response.ok) throw adminApiError(payload, "Không tải được thư viện tệp.");
      const parsed = mediaListResponseSchema.safeParse(payload);
      if (!parsed.success || parsed.data.page !== libraryPage || parsed.data.pageSize !== 25) throw new Error("Dữ liệu thư viện tệp không hợp lệ. Vui lòng thử tải lại.");
      if (controller.signal.aborted) return;
      setAssets(current => mergeMediaAssets(current.filter(asset => asset.id === attachment.current.value), parsed.data.assets));
      setLibraryAssets(parsed.data.assets.filter(asset => isSelectableMediaType(asset.mimeType, files, social)));
      setLibraryTotal(parsed.data.total);
      setLibraryPages(parsed.data.totalPages);
      setLoaded(true);
      setLibraryError("");
    }).catch((loadError) => {
      if (!controller.signal.aborted) setLibraryError(loadError instanceof Error ? loadError.message : "Không tải được thư viện tệp.");
    });
    return () => controller.abort();
  }, [files, social, libraryAttempt, isLibraryOpen, libraryPage, libraryQuery]);

  useEffect(() => {
    if (!value) return;
    const controller = new AbortController();
    fetch(`/api/v1/admin/media/${value}/usage`, { signal: controller.signal }).then(async (response) => {
      const payload = await readAdminJson(response);
      if (!response.ok) throw adminApiError(payload, "Không kiểm tra được nơi sử dụng tệp.");
      const parsed = mediaUsageSchema.safeParse(payload);
      if (!parsed.success) throw new Error("Dữ liệu nơi sử dụng tệp không hợp lệ.");
      if (!controller.signal.aborted) setUsageResult({ id: value, items: parsed.data.items });
    }).catch((loadError) => {
      if (!controller.signal.aborted) setUsageResult({ id: value, items: [], error: loadError instanceof Error ? loadError.message : "Không kiểm tra được nơi sử dụng tệp." });
    });
    return () => controller.abort();
  }, [value]);

  async function upload(file: File | undefined) {
    if (!file || disabled || uploading.current) return;
    uploading.current = true;
    const controller = new AbortController();
    uploadController.current = controller;
    const initialSelection = attachment.current.value;
    const initialFiles = attachment.current.files;
    uploadingCallback.current?.(true);
    setError("");
    setIsUploading(true);
    try {
      const asset = await uploadMediaFile(file, controller.signal, initialFiles, social);
      if (!asset) return;
      setAssets((current) => mergeMediaAssets(current, [asset]).slice(-26));
      if (attachment.current.value !== initialSelection || attachment.current.files !== initialFiles) {
        setError("Tệp đã được tải lên thư viện nhưng lựa chọn đã thay đổi. Hãy chọn lại tệp từ thư viện nếu cần gắn vào nội dung.");
        return;
      }
      await attachUploaded(asset, controller.signal);
    } catch (uploadError) {
      if (!controller.signal.aborted) setError(errorText(uploadError, "Không thể tải tệp lên."));
    } finally {
      finishUpload(controller.signal);
    }
  }

  // Gắn tệp vừa tải vào nội dung; lỗi lúc gắn vẫn báo là tệp đã nằm trong thư viện.
  async function attachUploaded(asset: MediaAsset, signal: AbortSignal) {
    try {
      attachment.current.onChange(asset.id);
      await attachment.current.onUploaded?.(asset);
    } catch (attachmentError) {
      if (!signal.aborted) setError(`Tệp đã được tải lên thư viện, nhưng chưa hoàn tất gắn vào nội dung. ${errorText(attachmentError, "Không thể lưu liên kết tệp.")}`);
    }
  }

  function finishUpload(signal: AbortSignal) {
    uploading.current = false;
    uploadController.current = null;
    if (!signal.aborted) {
      setIsUploading(false);
      uploadingCallback.current?.(false);
    }
    if (inputRef.current) inputRef.current.value = "";
  }

  function dropFile(event: DragEvent<HTMLElement>) {
    event.preventDefault();
    setDragging(false);
    if (!disabled && !isUploading) void upload(event.dataTransfer.files?.[0]);
  }
  const dropTarget = {
    onDragOver: (event: DragEvent<HTMLElement>) => { if (event.dataTransfer.types.includes("Files")) { event.preventDefault(); setDragging(true); } },
    onDragLeave: () => setDragging(false),
    onDrop: dropFile,
  };
  const words = files ? pickerWords.files : pickerWords.images;
  const formats = formatsFor(files, social);
  const selected = assets.find((asset) => asset.id === value);
  // Ảnh đã chọn hiện bản xem trước nhỏ thay cho biểu tượng tệp; qua bộ thu nhỏ của Next để không tải ảnh gốc vài MB.
  const thumbnail = selected && isImage(selected) ? <Image alt="" height={55} src={selected.url} width={104} /> : null;
  const label = customLabel ?? words.label;
  const showPreview = preview && Boolean(thumbnail);
  const busy = disabled || isUploading;
  // Thư viện đã tải xong đúng từ khóa đang gõ: mới cho chọn (tránh chọn nhầm ảnh của kết quả cũ).
  const locked = busy || !loaded || searchDraft !== libraryQuery;
  const { usage, usageError } = usageOf(usageResult, value);
  const altAsset = altPromptAsset(selected, files);
  const pickFile = () => inputRef.current?.click();
  // Ảnh đã chọn chỉ hiện thu nhỏ để form không bị kéo dài; rê chuột (sau một nhịp ngắn) hoặc bấm mới xem lớn giữa màn hình.
  const startPeek = (event: PointerEvent<HTMLElement>) => {
    if (event.pointerType !== "mouse") return;
    if (peekTimer.current) clearTimeout(peekTimer.current);
    peekTimer.current = setTimeout(() => setViewer((current) => current ?? "peek"), 250);
  };
  const stopPeek = () => {
    if (peekTimer.current) clearTimeout(peekTimer.current);
    setViewer((current) => current === "peek" ? null : current);
  };
  const openViewer = () => {
    if (peekTimer.current) clearTimeout(peekTimer.current);
    setViewer("open");
  };
  const toggleLibrary = () => { setLoaded(false); setLibraryError(""); setIsLibraryOpen((current) => !current); };
  // Chọn từ thư viện: bỏ qua khi đang tải lên hoặc kết quả chưa khớp từ khóa; lưới ảnh chọn xong thì đóng thư viện.
  const pickFromLibrary = (id: string | null) => {
    if (disabled || uploading.current || locked) return;
    onChange(id);
    if (!files) setIsLibraryOpen(false);
  };
  const library: LibraryView = { value, selected, assets: libraryAssets, locked, loaded, onPick: pickFromLibrary };

  return <section className="media-picker">
    <PickerHeading compact={compact} formats={formats} hint={hint} label={label} />
    <input accept={acceptFor(files, social)} aria-label={`Chọn tệp cho ${label}`} className="sr-only" tabIndex={-1} disabled={busy} onChange={(event) => void upload(event.target.files?.[0])} ref={inputRef} type="file" />
    {showPreview && selected ? <SelectedPreview dragging={dragging} dropTarget={dropTarget} onClose={() => setViewer(null)} onOpen={openViewer} onPeekStart={startPeek} onPeekStop={stopPeek} selected={selected} thumbnail={thumbnail} viewer={viewer} /> : null}
    {/* Đã có tệp thì chỉ còn dòng tệp (kéo thả tệp mới vào dòng đó để thay), không hiện thêm khung tải lên. */}
    {showPreview || value ? null : <UploadBox busy={busy} dragging={dragging} dropTarget={dropTarget} isUploading={isUploading} note={uploadNote({ files, hint, compact, formats })} onPick={pickFile} words={words} />}
    {selected && !showPreview ? <SelectedFileRow dragging={dragging} dropTarget={dropTarget} selected={selected} thumbnail={thumbnail} /> : null}
    <LibraryActions busy={busy} isLibraryOpen={isLibraryOpen} isUploading={isUploading} onPick={pickFile} onRemove={() => onChange(null)} onToggle={toggleLibrary} value={value} words={words} />
    {isLibraryOpen ? <div className="grid gap-3">
      <label>{words.search}<input className="admin-input" disabled={busy} maxLength={160} onChange={event => setSearchDraft(event.target.value)} onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }} placeholder="Tên tệp, mô tả hoặc chú thích…" value={searchDraft} /></label>
      {files ? <LibraryFileSelect {...library} /> : <LibraryImageGrid {...library} />}
      {/* Chỉ hiện nút trang khi có nhiều trang; luôn báo số kết quả. */}
      <LibraryPager loaded={loaded} locked={locked} onPage={(step) => { setLoaded(false); setLibraryPage(page => page + step); }} page={libraryPage} pages={libraryPages} total={libraryTotal} unit={words.unit} />
    </div> : null}
    {altAsset ? <MediaAltPrompt asset={altAsset} disabled={busy} onSaved={saved => setAssets(current => mergeMediaAssets(current, [saved]))} /> : null}
    {/* Một dòng nhỏ: tệp đang được dùng ở đâu (để biết đổi/xóa tệp sẽ ảnh hưởng chỗ nào); danh sách đầy đủ khi rê chuột. */}
    <UsageLine usage={usage} value={value} />
    {error ? <p className="media-picker__error" role="alert">{error}</p> : null}
    <MetadataStatus busy={busy} onRetry={() => { setMetadataResult(null); setLibraryAttempt(attempt => attempt + 1); }} result={metadataResult} value={value} />
    <LibraryStatus disabled={disabled} error={libraryError} loaded={loaded} onRetry={() => { setLibraryError(""); setLoaded(false); setLibraryAttempt((attempt) => attempt + 1); }} open={isLibraryOpen} />
    {usageError ? <p className="media-picker__error" role="alert">{usageError}</p> : null}
  </section>;
}
