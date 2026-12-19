"use client";

import { CircleCheck, ExternalLink, Eye, EyeOff, LoaderCircle, Maximize2, Monitor, Redo2, Smartphone, Tablet, TriangleAlert, Undo2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { z } from "zod";
import { builderPreviewDocumentSchema, builderPreviewResponseSchema, builderRegionMessageSchema, builderSelectionMessageSchema } from "@iorder/shared/server/publishing/builder-preview.contract";
import { useWebsiteUrl } from "./website-origin-context";
import { AdminApiError, adminApiError, readAdminJson } from "@/lib/admin-api";
import { AdminButton } from "./ui/admin-button";
import { AdminNotice } from "./ui/admin-feedback";
import { useAdminClientReady } from "./ui/use-admin-client-ready";
import { incompleteBlockNumber, previewReadyDocument } from "./ui/preview-document";
import { canvasSize } from "./builder-canvas-size";

const readySchema = z.object({ type: z.literal("iorder:preview-ready") }).strict();
// Trang xem trước phải báo "sẵn sàng" trong khoảng này, quá thì coi như website không trả về được.
const frameTimeoutMs = 20_000;

// getRandomValues dùng được cả trên CMS HTTP trong mạng nội bộ; randomUUID chỉ có ở secure context.
function createPreviewId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** Đích sửa của đầu trang / chân trang khi bấm vào chúng trên bản xem trước (thành phần dùng chung của cả website, không thuộc khối nào của trang). */
export type PreviewRegionTargets = Partial<Record<"header" | "footer", { actionLabel: string; scope: string } & ({ href: string; onEdit?: never } | { onEdit: () => void; href?: never })>>;

/** Trạng thái của bản xem trước, dùng để chọn chữ báo ở thanh công cụ, cửa sổ riêng và hộp toàn màn hình. */
type PreviewState = { valid: boolean; message: string; pending: boolean; outdated: boolean; frameFailed: boolean; incompleteHint: string };
type RegionKey = "header" | "footer";

const devices = [{ value: "desktop", label: "Máy tính", Icon: Monitor }, { value: "tablet", label: "Máy tính bảng", Icon: Tablet }, { value: "mobile", label: "Điện thoại", Icon: Smartphone }] as const;

function canvasStatusText({ valid, message, pending, outdated, incompleteHint }: PreviewState) {
  if (!valid) return `Chưa đủ thông tin để cập nhật. Đang hiện lần hợp lệ gần nhất.${incompleteHint}`;
  if (message) return "Bản xem trước chưa được cập nhật.";
  if (pending) return "Đang cập nhật…";
  return outdated ? "Có thay đổi, canvas tự cập nhật sau giây lát (hoặc bấm nút cập nhật)." : "Xem trước đã khớp nội dung đang nhập · Chưa lưu vào nội dung.";
}

// Nhãn ngắn và biểu tượng của ô trạng thái: lỗi/thiếu thông tin (cảnh báo), đang cập nhật (quay), đã cập nhật.
function statusBadge(state: PreviewState) {
  const warn = !state.valid || Boolean(state.message) || state.frameFailed;
  const busy = state.valid && !state.message && state.pending;
  const updating = busy || state.outdated;
  const text = !state.valid ? "Thiếu thông tin" : state.message || state.frameFailed ? "Chưa xem được" : updating ? "Đang cập nhật…" : "Đã cập nhật";
  return { warn, spinning: !warn && updating, Icon: warn ? TriangleAlert : updating ? LoaderCircle : CircleCheck, text };
}

function popupHintText({ pending, outdated }: PreviewState) {
  if (pending) return "Đang cập nhật cửa sổ xem trước…";
  return outdated ? "Có thay đổi chưa cập nhật. Bấm nút cập nhật xem trước." : "Cửa sổ xem trước đã khớp nội dung đang nhập · Nội dung chưa được lưu.";
}

function dialogStatusText({ valid, message, pending, outdated, incompleteHint }: PreviewState) {
  if (!valid) return `Chưa đủ thông tin để cập nhật xem trước.${incompleteHint}`;
  if (message) return "Bản xem trước chưa được cập nhật.";
  if (pending) return "Đang cập nhật xem trước…";
  return outdated ? "Có thay đổi chưa cập nhật. Bấm Làm mới để cập nhật." : "Đã khớp bản đang nhập · Chưa lưu vào nội dung.";
}

function emptyCanvasText({ valid, message }: PreviewState) {
  if (!valid) return "Bản xem trước sẽ xuất hiện khi nội dung hợp lệ.";
  return message ? "Chưa có bản xem trước." : "Đang tải bản xem trước…";
}

function StatusBadge({ state, canvasStatus }: { state: PreviewState; canvasStatus: string }) {
  const { warn, spinning, Icon, text } = statusBadge(state);
  return <span aria-live="polite" className={`admin-canvas-status${warn ? " admin-canvas-status--warn" : ""}`} role="status" title={`${canvasStatus} Bấm vào một phần trên bản xem trước để sửa phần đó.`}><Icon aria-hidden="true" className={spinning ? "admin-canvas-spin" : undefined} size={16} />{text}</span>;
}

function UndoRedo({ onUndo, onRedo, canUndo, canRedo }: { onUndo?: () => void; onRedo?: () => void; canUndo: boolean; canRedo: boolean }) {
  if (!onUndo || !onRedo) return null;
  return <div aria-label="Hoàn tác và làm lại" className="admin-canvas-segment" role="group">
    <button aria-label="Hoàn tác" className="admin-canvas-tool" disabled={!canUndo} onClick={onUndo} title="Hoàn tác (Ctrl+Z)" type="button"><Undo2 aria-hidden="true" size={16} /></button>
    <button aria-label="Làm lại" className="admin-canvas-tool" disabled={!canRedo} onClick={onRedo} title="Làm lại (Ctrl+Shift+Z)" type="button"><Redo2 aria-hidden="true" size={16} /></button>
  </div>;
}

// Bấm vào đầu trang / chân trang trên bản xem trước: nói rõ đây là phần dùng chung và chỉ chỗ sửa.
function RegionNotice({ region, regions }: { region: RegionKey | null; regions?: PreviewRegionTargets }) {
  const target = region ? regions?.[region] : undefined;
  if (!target) return null;
  return <div className="admin-canvas-region" role="status"><span><strong>{region === "header" ? "Đầu trang (Header)" : "Chân trang (Footer)"}</strong> — {target.scope}. {target.onEdit ? "Sửa ngay tại đây, không nằm trong nội dung của trang này." : "Sửa ở màn riêng, không nằm trong nội dung của trang này."}</span>{target.onEdit ? <AdminButton onClick={target.onEdit} size="sm" variant="secondary">{target.actionLabel}</AdminButton> : <AdminButton href={target.href ?? "#"} size="sm" target="_blank" variant="secondary">{target.actionLabel}</AdminButton>}</div>;
}

function RetryNotice({ message, onRetry }: { message: string; onRetry: () => void }) {
  return <><AdminNotice tone="warning">{message}</AdminNotice><AdminButton onClick={onRetry} size="sm" variant="secondary">Thử cập nhật xem trước</AdminButton></>;
}

function PopupStatus({ state, onRetry }: { state: PreviewState; onRetry: () => void }) {
  if (!state.valid) return <AdminNotice tone="warning">Hoàn thiện các trường bắt buộc để cập nhật cửa sổ xem trước. Cửa sổ vẫn giữ lần hợp lệ gần nhất.</AdminNotice>;
  return state.message ? <RetryNotice message={state.message} onRetry={onRetry} /> : <p className="admin-help">{popupHintText(state)}</p>;
}

function DialogNotice({ state, onRetry }: { state: PreviewState; onRetry: () => void }) {
  if (!state.valid) return <AdminNotice tone="warning">Hoàn thiện tên, đường dẫn và các trường bắt buộc để cập nhật xem trước. Bản đang hiển thị là lần hợp lệ gần nhất.</AdminNotice>;
  return state.message ? <div className="grid gap-2"><RetryNotice message={state.message} onRetry={onRetry} /></div> : null;
}

// Tài liệu xem trước đã chuẩn hóa: chuỗi để so với lần đã gửi, hợp lệ hay chưa và (nếu chưa) thành phần nào còn thiếu.
function documentStatus(document: unknown) {
  const documentCheck = builderPreviewDocumentSchema.safeParse(document);
  const incompleteBlock = documentCheck.success ? null : incompleteBlockNumber(documentCheck.error.issues[0]?.path ?? []);
  return { serialized: JSON.stringify(document), validDocument: documentCheck.success, incompleteHint: incompleteBlock ? ` Kiểm tra thành phần số ${incompleteBlock}.` : "" };
}

function previewAddress(websiteUrl: (path: string) => string, preview: { token: string; sequence: number } | null) {
  const token = preview?.token ?? "";
  return { token, previewUrl: token ? websiteUrl(`/cms-preview?token=${encodeURIComponent(token)}&version=${preview?.sequence ?? 0}`) : "" };
}

/** Nội dung (dạng chuỗi) của lần xem trước đã dựng xong; chưa có thì undefined. */
const shownDocument = (preview: { document: string } | null) => preview?.document;

// Có thay đổi hợp lệ chưa gửi đi, và lúc này không bận hay lỗi: sẽ tự cập nhật (hoặc bấm nút cập nhật).
function isOutdated(valid: boolean, pending: boolean, message: string, dirty: boolean) {
  return valid && !pending && !message && dirty;
}

function PhoneToggle({ shown, onToggle }: { shown: boolean; onToggle: () => void }) {
  return <button aria-expanded={shown} className="admin-builder-preview__toggle" onClick={onToggle} type="button">{shown ? <EyeOff aria-hidden="true" size={16} /> : <Eye aria-hidden="true" size={16} />}{shown ? "Ẩn bản xem trước" : "Hiện bản xem trước"}</button>;
}

function FrameProblem({ state, onRetry }: { state: PreviewState; onRetry: () => void }) {
  if (!state.message && !state.frameFailed) return null;
  return <div className="grid gap-2"><AdminNotice tone="warning">{state.message || "Website chưa trả về bản xem trước. Nội dung bạn nhập vẫn được giữ."}</AdminNotice><AdminButton onClick={onRetry} size="sm" variant="secondary">Thử cập nhật xem trước</AdminButton></div>;
}

export function BuilderLivePreview({ refreshSignal = 0, regions, document: rawDocument, documentId, selectedIndex, onSelect, onUndo, onRedo, canUndo = false, canRedo = false }: { refreshSignal?: number; regions?: PreviewRegionTargets; document: unknown; documentId: string | null; selectedIndex: number | null; onSelect: (index: number, item?: string, field?: string) => void; onUndo?: () => void; onRedo?: () => void; canUndo?: boolean; canRedo?: boolean }) {
  const [preview, setPreview] = useState<{ token: string; sequence: number; document: string } | null>(null);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [device, setDevice] = useState<"desktop" | "tablet" | "mobile">("desktop");
  // Thu phóng canvas: "fit" = vừa khung (không quá 100%); số cố định thì khung xem trước cuộn khi lớn hơn.
  const [zoom, setZoom] = useState<"fit" | 0.5 | 0.75 | 1>("fit");
  const [isOpen, setIsOpen] = useState(false);
  // Chỉ có tác dụng trên điện thoại (CSS): bản xem trước chiếm cả màn đầu nên mặc định thu gọn.
  const [shownOnPhone, setShownOnPhone] = useState(false);
  const [popupOpen, setPopupOpen] = useState(false);
  const [region, setRegion] = useState<RegionKey | null>(null);
  const clientReady = useAdminClientReady();
  const dialog = useRef<HTMLDialogElement>(null);
  const popup = useRef<Window | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const canvasFrame = useRef<HTMLIFrameElement>(null);
  const root = useRef<HTMLElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  // Đo theo vỏ ngoài (bề ngang do lưới quyết định, không phụ thuộc iframe bên trong) để tính tỉ lệ thu nhỏ.
  useEffect(() => {
    const outer = root.current;
    const inner = viewport.current;
    if (!outer || !inner) return;
    const measure = () => setBox({ width: Math.max(0, outer.clientWidth - 2), height: Math.max(0, inner.clientHeight - 2) });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(outer);
    observer.observe(inner);
    return () => observer.disconnect();
  }, []);
  const previewId = useRef<string | null>(null);
  const sequence = useRef(0);
  const callbacks = useRef({ onSelect, selectedIndex });
  useEffect(() => { callbacks.current = { onSelect, selectedIndex }; }, [onSelect, selectedIndex]);
  // Khối đang soạn dở (Hình ảnh chưa chọn ảnh, Video chưa có link) được thay bằng khối ẩn để không làm đứng cả bản xem trước.
  const document = useMemo(() => previewReadyDocument(rawDocument), [rawDocument]);
  const { serialized, validDocument, incompleteHint } = documentStatus(document);
  const websiteUrl = useWebsiteUrl();
  const origin = new URL(websiteUrl("/")).origin;
  // Bản xem trước chỉ gửi lên máy chủ khi mở canvas lần đầu và khi bấm nút cập nhật, không gửi sau mỗi lần gõ.
  const active = clientReady || isOpen || popupOpen;
  const latestDocument = useRef(serialized);
  useEffect(() => { latestDocument.current = serialized; }, [serialized]);
  const { token, previewUrl } = previewAddress(websiteUrl, preview);

  useEffect(() => {
    const sent = latestDocument.current ?? "null";
    const parsed = builderPreviewDocumentSchema.safeParse(JSON.parse(sent));
    if (!active || !parsed.success) return;
    const controller = new AbortController();
    const current = ++sequence.current;
    const isCurrent = () => !controller.signal.aborted && current === sequence.current;
    void (async () => {
      setPending(true);
      setMessage("");
      try {
        previewId.current ??= createPreviewId();
        const response = await fetch("/api/v1/admin/builder-preview", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ previewId: previewId.current, documentId, sequence: current, parentOrigin: window.location.origin, document: parsed.data }), signal: controller.signal });
        const body: unknown = await readAdminJson(response);
        if (!response.ok) throw adminApiError(body, "Không cập nhật được bản xem trước.");
        const parsedResponse = builderPreviewResponseSchema.safeParse(body);
        if (!parsedResponse.success) throw new AdminApiError("Phản hồi xem trước không hợp lệ. Hãy thử lại.");
        const result = parsedResponse.data;
        if (isCurrent() && result.sequence === current) setPreview({ ...result, document: sent });
      } catch (error) { if (isCurrent()) setMessage(error instanceof AdminApiError ? error.message : "Không kết nối được máy chủ xem trước. Bản nhập của bạn vẫn được giữ lại."); }
      finally { if (isCurrent()) setPending(false); }
    })();
    return () => controller.abort();
  }, [documentId, attempt, active, refreshSignal]);

  // Tự cập nhật khi bạn ngừng thao tác một lúc (không gửi sau mỗi lần gõ); bản đang lỗi và lúc đang gửi thì không tự gửi lại.
  const dirty = shownDocument(preview) !== serialized;
  useEffect(() => {
    if (!clientReady || !validDocument || !dirty || pending || message) return;
    const timer = window.setTimeout(() => setAttempt(value => value + 1), 1500);
    return () => window.clearTimeout(timer);
  }, [clientReady, validDocument, dirty, pending, message, serialized]);
  useEffect(() => {
    if (popupOpen && popup.current && !popup.current.closed && previewUrl) popup.current.location.replace(previewUrl);
  }, [previewUrl, popupOpen]);

  useEffect(() => {
    if (!popupOpen) return;
    const timer = window.setInterval(() => { if (!popup.current || popup.current.closed) { popup.current = null; setPopupOpen(false); } }, 500);
    return () => clearInterval(timer);
  }, [popupOpen]);
  useEffect(() => () => { popup.current?.close(); }, []);

  // Website tắt, bản xem trước hết hạn hay trang lỗi đều không gửi lời "sẵn sàng": phải nói ra, không để khung trắng mà vẫn báo đã cập nhật.
  const frameTimer = useRef<number | undefined>(undefined);
  const [failedUrl, setFailedUrl] = useState("");
  const frameShown = Boolean(previewUrl) && box.width > 0;
  useEffect(() => {
    if (!frameShown) return;
    frameTimer.current = window.setTimeout(() => setFailedUrl(previewUrl), frameTimeoutMs);
    return () => window.clearTimeout(frameTimer.current);
  }, [previewUrl, frameShown]);
  const frameFailed = failedUrl !== "" && failedUrl === previewUrl;

  useEffect(() => {
    // Tin nhắn chỉ nhận từ đúng website và từ khung/cửa sổ xem trước của chính màn này.
    const fromPreview = (source: MessageEventSource | null) => source === frame.current?.contentWindow || source === canvasFrame.current?.contentWindow || source === popup.current;
    function receive(event: MessageEvent) {
      if (event.origin !== origin || !fromPreview(event.source)) return;
      const region = builderRegionMessageSchema.safeParse(event.data);
      if (region.success) setRegion(region.data.region);
      const selection = builderSelectionMessageSchema.safeParse(event.data);
      if (selection.success) { setRegion(null); callbacks.current.onSelect(selection.data.index, selection.data.item, selection.data.field); }
      if (!readySchema.safeParse(event.data).success) return;
      if (event.source === canvasFrame.current?.contentWindow) { window.clearTimeout(frameTimer.current); setFailedUrl(""); }
      if (callbacks.current.selectedIndex !== null) (event.source as Window).postMessage({ type: "iorder:highlight-block", index: callbacks.current.selectedIndex }, origin);
    }
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [origin]);
  useEffect(() => {
    if (selectedIndex === null) return;
    const highlight = { type: "iorder:highlight-block", index: selectedIndex };
    frame.current?.contentWindow?.postMessage(highlight, origin);
    canvasFrame.current?.contentWindow?.postMessage(highlight, origin);
    if (popup.current && !popup.current.closed) popup.current.postMessage(highlight, origin);
  }, [selectedIndex, origin]);

  function openPopup() {
    if (outdated) refresh();
    previewId.current ??= createPreviewId();
    const target = window.open(previewUrl || "about:blank", `iorder-preview-${previewId.current}`, "popup,width=1280,height=900,resizable=yes,scrollbars=yes");
    if (!target) { setMessage("Trình duyệt đang chặn cửa sổ mới. Bạn có thể dùng Xem trước trang hoặc cho phép cửa sổ bật lên cho CMS."); dialog.current?.showModal(); setIsOpen(true); return; }
    if (!previewUrl) { target.document.title = "Đang tải bản xem trước"; target.document.body.textContent = "Đang tải bản xem trước từ CMS…"; }
    popup.current = target;
    setPopupOpen(true);
    target.focus();
  }

  const outdated = isOutdated(validDocument, pending, message, dirty);
  const state: PreviewState = { valid: validDocument, message, pending, outdated, frameFailed, incompleteHint };
  const refresh = () => setAttempt(value => value + 1);
  // "Vừa khung": trang dựng đúng bằng bề ngang canvas (không thu nhỏ khi canvas ≥ 1280px); số cố định: bề ngang = canvas / tỉ lệ.
  const { virtualWidth, fitScale, scale } = canvasSize(device, zoom, box.width);
  // Chiều cao khung của trang luôn lấp đầy canvas (không để dải trống phía dưới). Phần đầu trang "cao một màn hình"
  // được giới hạn riêng trong trang xem trước (builder-preview-bridge) nên không bị kéo giãn theo khung.
  const virtualHeight = box.height ? Math.max(480, Math.round(box.height / scale)) : 720;
  return <section aria-label="Xem trước trực tiếp" className={`admin-builder-preview${shownOnPhone ? "" : " admin-builder-preview--collapsed"}`} ref={root}>
    <PhoneToggle onToggle={() => setShownOnPhone(value => !value)} shown={shownOnPhone} />
    <div className="admin-builder-canvas__toolbar">
      <div aria-label="Thiết bị xem trước" className="admin-canvas-segment" role="radiogroup">
        {devices.map(({ value, label, Icon }) => <button aria-checked={device === value} aria-label={label} className="admin-canvas-tool" key={value} onClick={() => setDevice(value)} role="radio" title={label} type="button"><Icon aria-hidden="true" size={16} /></button>)}
      </div>
      <select aria-label="Thu phóng canvas" className="admin-canvas-zoom" onChange={event => setZoom(event.target.value === "fit" ? "fit" : Number(event.target.value) as 0.5 | 0.75 | 1)} title="Thu phóng canvas so với kích thước thật" value={String(zoom)}>
        <option value="fit">Vừa khung ({Math.round(fitScale * 100)}%)</option><option value="0.5">50%</option><option value="0.75">75%</option><option value="1">100%</option>
      </select>
      <UndoRedo canRedo={canRedo} canUndo={canUndo} onRedo={onRedo} onUndo={onUndo} />
      <StatusBadge canvasStatus={canvasStatusText(state)} state={state} />
      <div className="admin-canvas-actions">
        <button className="admin-canvas-tool admin-canvas-tool--text" disabled={!clientReady} onClick={() => { if (outdated) refresh(); dialog.current?.showModal(); setIsOpen(true); }} type="button"><Maximize2 aria-hidden="true" size={16} />Toàn màn hình</button>
        <button aria-label="Mở trong cửa sổ riêng" className="admin-canvas-tool" disabled={!clientReady || !validDocument} onClick={openPopup} title="Mở trong cửa sổ riêng" type="button"><ExternalLink aria-hidden="true" size={16} /></button>
      </div>
    </div>
    <RegionNotice region={region} regions={regions} />
    <FrameProblem onRetry={refresh} state={state} />
    <div className="admin-builder-canvas__viewport" ref={viewport}>
      {token && box.width > 0 ? <div className="admin-builder-canvas__stage" style={{ width: Math.round(virtualWidth * scale), height: Math.round(virtualHeight * scale) }}><iframe ref={canvasFrame} title="Canvas xem trước website" sandbox="allow-scripts allow-same-origin" referrerPolicy="no-referrer" src={previewUrl} style={{ width: virtualWidth, height: virtualHeight, transform: `scale(${scale})` }} /></div> : <p className="admin-help">{emptyCanvasText(state)}</p>}
    </div>
    {popupOpen && !isOpen ? <div className="admin-builder-preview__status" aria-live="polite"><PopupStatus onRetry={refresh} state={state} /></div> : null}
    {clientReady ? createPortal(<dialog aria-labelledby="builder-preview-title" className="admin-builder-preview-dialog" onClose={() => setIsOpen(false)} ref={dialog}>
    <header><strong id="builder-preview-title">Xem trước trang</strong><div className="admin-builder-preview__devices"><AdminButton onClick={refresh} size="sm" variant="ghost">Làm mới</AdminButton><AdminButton aria-pressed={device === "desktop"} onClick={() => setDevice("desktop")} size="sm" variant="ghost">Máy tính</AdminButton><AdminButton aria-pressed={device === "mobile"} onClick={() => setDevice("mobile")} size="sm" variant="ghost">Điện thoại</AdminButton><AdminButton disabled={!validDocument} onClick={openPopup} size="sm" variant="ghost">Cửa sổ riêng ↗</AdminButton><AdminButton onClick={() => dialog.current?.close()} size="sm" variant="secondary">Đóng xem trước</AdminButton></div></header>
    <p className="admin-help" role="status">{dialogStatusText(state)}</p>
    <DialogNotice onRetry={refresh} state={state} />
    <div className={`admin-builder-preview__viewport${device === "mobile" ? " admin-builder-preview__viewport--mobile" : ""}`}>
      {token && isOpen ? <iframe ref={frame} title="Bản xem trước website" sandbox="allow-scripts allow-same-origin" referrerPolicy="no-referrer" src={previewUrl} /> : <p className="admin-help">Bản xem trước sẽ xuất hiện khi nội dung hợp lệ.</p>}
    </div>
    </dialog>, window.document.body) : null}
  </section>;
}
