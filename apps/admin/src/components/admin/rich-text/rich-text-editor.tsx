"use client";

import { EditorContent, useEditor, type Editor } from "@tiptap/react";
import { Placeholder } from "@tiptap/extensions";
import {
  Bold, Columns3, FileUp, Heading2, Heading3, Heading4, ImagePlus, Italic, Link2, List, ListOrdered,
  Minus, Pilcrow, Plus, Quote, Redo2, RemoveFormatting, Rows3, SquarePlay, Strikethrough, Table as TableIcon,
  Trash2, Underline, Undo2, Unlink, Wallpaper,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { imageMediaAccept } from "@iorder/shared/server/media/media-types";

import { bannerOpacityLimits, bannerOverlayDefaults, type BannerHeight, type BannerOverlay, type ImageAlign, type RichDocument } from "@iorder/shared/server/shared/rich-text";
import { youtubeVideoId, youtubeWatchUrl } from "@iorder/shared/server/shared/youtube";
import { useAdminConfirm } from "../ui/admin-confirm-dialog";
import { useAdminToast } from "../ui/admin-feedback";
import { BlockLibrary } from "../ui/block-library";
import { contentLibraryGroups, contentLibraryItems, contentLibraryThumbnails, type ContentLibraryValue } from "./content-library";
import { imageWraps } from "./image-view";
import { importAccept, importFile } from "./import-content";
import { richTextExtensions, uploadContentImage as uploadImage } from "./schema";
import { contentTemplates } from "./templates";

function ToolButton({ label, active, disabled, onClick, children }: { label: string; active?: boolean; disabled?: boolean; onClick: () => void; children: ReactNode }) {
  return <button aria-label={label} aria-pressed={active} className={active ? "admin-rte__tool admin-rte__tool--active" : "admin-rte__tool"} disabled={disabled} onClick={onClick} onMouseDown={(event) => event.preventDefault()} title={label} type="button">{children}</button>;
}

const widthOptions = [25, 33, 50, 75, 100].map((value) => ({ value: String(value), label: value === 100 ? "Toàn khổ" : `${value}%` }));
const videoWidthOptions = [50, 60, 75, 90, 100].map((value) => ({ value: String(value), label: value === 100 ? "Toàn khổ" : `${value}%` }));
const overlayOptions: { value: BannerOverlay; label: string }[] = [{ value: "dark", label: "Tối" }, { value: "light", label: "Sáng" }, { value: "none", label: "Không" }];
const heightOptions: { value: BannerHeight; label: string }[] = [{ value: "short", label: "Thấp" }, { value: "medium", label: "Vừa" }, { value: "tall", label: "Cao" }];

function Segmented<T extends string>({ label, value, options, disabled, onChange }: { label: string; value: T; options: { value: T; label: string }[]; disabled?: boolean; onChange: (value: T) => void }) {
  return <div aria-label={label} className="admin-rte__segmented" role="group">
    <span>{label}</span>
    {options.map((option) => <button aria-pressed={value === option.value} className={value === option.value ? "admin-rte__seg admin-rte__seg--active" : "admin-rte__seg"} disabled={disabled} key={option.value} onClick={() => onChange(option.value)} onMouseDown={(event) => event.preventDefault()} type="button">{option.label}</button>)}
  </div>;
}

function isEmptyDoc(editor: Editor) {
  return editor.isEmpty || !editor.getText().trim();
}

type RichTextEditorProps = {
  value: RichDocument | null;
  onChange: (doc: RichDocument) => void;
  /** Tiêu đề H1 lấy từ file nhập (để điền vào tiêu đề bài nếu còn trống). */
  onImportTitle?: (title: string) => void;
  placeholder?: string;
  disabled?: boolean;
  showTemplates?: boolean;
};

type Chain = () => ReturnType<Editor["chain"]>;
type EditorState = ReturnType<typeof editorState>;
type ImageAttrs = { alt: string | null; title: string | null; width: number; align: ImageAlign };
type BannerAttrs = { overlay: BannerOverlay; height: BannerHeight; opacity: number | null };
type VideoAttrs = { videoId: string; caption: string | null; width: number };
type SetAttrs = (attrs: Record<string, unknown>, focus?: boolean) => void;

function editorState(editor: Editor) {
  return {
    paragraph: editor.isActive("paragraph"),
    h2: editor.isActive("heading", { level: 2 }), h3: editor.isActive("heading", { level: 3 }), h4: editor.isActive("heading", { level: 4 }),
    bold: editor.isActive("bold"), italic: editor.isActive("italic"), underline: editor.isActive("underline"), strike: editor.isActive("strike"),
    bullet: editor.isActive("bulletList"), ordered: editor.isActive("orderedList"), quote: editor.isActive("blockquote"),
    link: editor.isActive("link"), table: editor.isActive("table"),
    image: editor.isActive("image"), banner: editor.isActive("imageBanner"), video: editor.isActive("youtube"),
    canUndo: editor.can().undo(), canRedo: editor.can().redo(),
    words: editor.getText().split(/\s+/).filter(Boolean).length,
  };
}

// Thuộc tính của ảnh / khối ảnh nền / video đang chọn (null khi không chọn loại đó).
function selectionAttrs(editor: Editor, state: EditorState) {
  return {
    imageAttrs: state.image ? editor.getAttributes("image") as ImageAttrs : null,
    bannerAttrs: state.banner ? editor.getAttributes("imageBanner") as BannerAttrs : null,
    videoAttrs: state.video ? editor.getAttributes("youtube") as VideoAttrs : null,
  };
}

const bannerOpacityOf = (attrs: BannerAttrs) => attrs.opacity ?? (attrs.overlay === "light" ? bannerOverlayDefaults.light : bannerOverlayDefaults.dark);

type ToolbarProps = {
  chain: Chain; locked: boolean; state: EditorState; showTemplates: boolean;
  onLink: () => void; onImage: () => void; onBanner: () => void; onVideo: () => void; onFile: () => void; onPick: (value: ContentLibraryValue) => void;
};

function EditorToolbar({ chain, locked, state, showTemplates, onLink, onImage, onBanner, onVideo, onFile, onPick }: ToolbarProps) {
  return <div aria-label="Định dạng nội dung" className="admin-rte__toolbar" role="toolbar">
    <ToolButton disabled={locked || !state.canUndo} label="Hoàn tác (Ctrl+Z)" onClick={() => chain().undo().run()}><Undo2 size={16} /></ToolButton>
    <ToolButton disabled={locked || !state.canRedo} label="Làm lại (Ctrl+Y)" onClick={() => chain().redo().run()}><Redo2 size={16} /></ToolButton>
    <span className="admin-rte__divider" />
    <ToolButton active={state.paragraph} disabled={locked} label="Đoạn văn" onClick={() => chain().setParagraph().run()}><Pilcrow size={16} /></ToolButton>
    <ToolButton active={state.h2} disabled={locked} label="Tiêu đề lớn (H2) — hiện trong mục lục" onClick={() => chain().toggleHeading({ level: 2 }).run()}><Heading2 size={16} /></ToolButton>
    <ToolButton active={state.h3} disabled={locked} label="Tiêu đề nhỏ (H3) — hiện trong mục lục" onClick={() => chain().toggleHeading({ level: 3 }).run()}><Heading3 size={16} /></ToolButton>
    <ToolButton active={state.h4} disabled={locked} label="Tiêu đề phụ (H4)" onClick={() => chain().toggleHeading({ level: 4 }).run()}><Heading4 size={16} /></ToolButton>
    <span className="admin-rte__divider" />
    <ToolButton active={state.bold} disabled={locked} label="In đậm (Ctrl+B)" onClick={() => chain().toggleBold().run()}><Bold size={16} /></ToolButton>
    <ToolButton active={state.italic} disabled={locked} label="In nghiêng (Ctrl+I)" onClick={() => chain().toggleItalic().run()}><Italic size={16} /></ToolButton>
    <ToolButton active={state.underline} disabled={locked} label="Gạch chân (Ctrl+U)" onClick={() => chain().toggleUnderline().run()}><Underline size={16} /></ToolButton>
    <ToolButton active={state.strike} disabled={locked} label="Gạch ngang" onClick={() => chain().toggleStrike().run()}><Strikethrough size={16} /></ToolButton>
    <ToolButton active={state.link} disabled={locked} label="Chèn liên kết" onClick={onLink}><Link2 size={16} /></ToolButton>
    {state.link ? <ToolButton disabled={locked} label="Bỏ liên kết" onClick={() => chain().extendMarkRange("link").unsetLink().run()}><Unlink size={16} /></ToolButton> : null}
    <ToolButton disabled={locked} label="Xóa định dạng" onClick={() => chain().unsetAllMarks().clearNodes().run()}><RemoveFormatting size={16} /></ToolButton>
    <span className="admin-rte__divider" />
    <ToolButton active={state.bullet} disabled={locked} label="Danh sách chấm" onClick={() => chain().toggleBulletList().run()}><List size={16} /></ToolButton>
    <ToolButton active={state.ordered} disabled={locked} label="Danh sách số" onClick={() => chain().toggleOrderedList().run()}><ListOrdered size={16} /></ToolButton>
    <ToolButton active={state.quote} disabled={locked} label="Trích dẫn" onClick={() => chain().toggleBlockquote().run()}><Quote size={16} /></ToolButton>
    <ToolButton disabled={locked} label="Đường kẻ ngang" onClick={() => chain().setHorizontalRule().run()}><Minus size={16} /></ToolButton>
    <ToolButton disabled={locked} label="Chèn ảnh (tải lên Thư viện hình ảnh & tệp)" onClick={onImage}><ImagePlus size={16} /></ToolButton>
    <ToolButton active={state.banner} disabled={locked} label="Khối ảnh nền (chữ đè lên ảnh)" onClick={onBanner}><Wallpaper size={16} /></ToolButton>
    <ToolButton active={state.video} disabled={locked} label="Chèn video YouTube (dán link)" onClick={onVideo}><SquarePlay size={16} /></ToolButton>
    <ToolButton active={state.table} disabled={locked} label="Chèn bảng 3×3" onClick={() => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()}><TableIcon size={16} /></ToolButton>
    {state.table ? <>
      <ToolButton disabled={locked} label="Thêm hàng bên dưới" onClick={() => chain().addRowAfter().run()}><Rows3 size={16} /></ToolButton>
      <ToolButton disabled={locked} label="Thêm cột bên phải" onClick={() => chain().addColumnAfter().run()}><Columns3 size={16} /></ToolButton>
      <ToolButton disabled={locked} label="Xóa hàng đang chọn" onClick={() => chain().deleteRow().run()}><Rows3 className="admin-rte__danger" size={16} /></ToolButton>
      <ToolButton disabled={locked} label="Xóa bảng" onClick={() => chain().deleteTable().run()}><Trash2 className="admin-rte__danger" size={16} /></ToolButton>
    </> : null}
    <span className="admin-rte__spacer" />
    <BlockLibrary disabled={locked} groups={showTemplates ? contentLibraryGroups : contentLibraryGroups.filter((group) => group !== "Mẫu bài")} items={contentLibraryItems(showTemplates)} onPick={onPick} trigger={{ className: "admin-rte__tool admin-rte__tool--text", icon: <Plus size={16} />, title: "Chèn mẫu bài, hình ảnh, video, bảng hoặc trích dẫn" }} searchPlaceholder="Tìm: mẫu bài, ảnh nền, video…" thumbnails={contentLibraryThumbnails} />
    <ToolButton disabled={locked} label="Nhập từ file Word (.docx), Markdown (.md) hoặc HTML" onClick={onFile}><FileUp size={16} /><span>Nhập file</span></ToolButton>
  </div>;
}

// Ô nhập một dòng (liên kết, link YouTube): Enter để áp dụng, Esc để hủy. Không có bản nháp thì không hiện.
function DraftBar({ label, placeholder, value, applyLabel, onChange, onApply }: { label: string; placeholder: string; value: string | null; applyLabel: string; onChange: (value: string | null) => void; onApply: () => void }) {
  if (value === null) return null;
  return <div className="admin-rte__linkbar">
    <input aria-label={label} autoFocus onChange={(event) => onChange(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") { event.preventDefault(); onApply(); } if (event.key === "Escape") onChange(null); }} placeholder={placeholder} value={value} />
    <button className="admin-button admin-button--primary admin-button--sm" onClick={onApply} type="button">{applyLabel}</button>
    <button className="admin-button admin-button--ghost admin-button--sm" onClick={() => onChange(null)} type="button">Hủy</button>
  </div>;
}

function VideoBar({ attrs, chain, locked, setAttrs, onChangeLink }: { attrs: VideoAttrs | null; chain: Chain; locked: boolean; setAttrs: SetAttrs; onChangeLink: (url: string) => void }) {
  if (!attrs) return null;
  const width = attrs.width ?? 100;
  return <div aria-label="Tùy chỉnh video" className="admin-rte__contextbar" role="group">
    <Segmented disabled={locked} label={`Rộng ${width}%`} onChange={(value) => setAttrs({ width: Number(value) })} options={videoWidthOptions} value={String(width)} />
    <label className="admin-rte__field">Chú thích<input disabled={locked} maxLength={500} onChange={(event) => setAttrs({ caption: event.target.value || null }, false)} placeholder="Hiện dưới video (không bắt buộc)" value={attrs.caption ?? ""} /></label>
    <a className="admin-button admin-button--ghost admin-button--sm" href={youtubeWatchUrl(attrs.videoId)} rel="noopener noreferrer" target="_blank">Xem trên YouTube</a>
    <button className="admin-button admin-button--ghost admin-button--sm" disabled={locked} onClick={() => onChangeLink(youtubeWatchUrl(attrs.videoId))} type="button"><SquarePlay size={14} />Đổi link</button>
    <button className="admin-button admin-button--ghost admin-button--sm admin-rte__danger" disabled={locked} onClick={() => chain().deleteSelection().run()} type="button"><Trash2 size={14} />Xóa video</button>
  </div>;
}

function ImageBar({ attrs, locked, setAttrs }: { attrs: ImageAttrs | null; locked: boolean; setAttrs: SetAttrs }) {
  if (!attrs) return null;
  const width = attrs.width ?? 100;
  const wrap = attrs.width >= 100 ? "center" : attrs.align;
  return <div aria-label="Tùy chỉnh ảnh" className="admin-rte__contextbar" role="group">
    <Segmented disabled={locked} label={`Rộng ${width}%`} onChange={(value) => setAttrs({ width: Number(value), ...(value === "100" ? { align: "center" } : {}) })} options={widthOptions} value={String(width)} />
    <div aria-label="Ngắt dòng" className="admin-rte__segmented" role="group">
      <span>Ngắt dòng</span>
      {imageWraps.map(({ value, label, Icon }) => <ToolButton active={wrap === value} disabled={locked} key={value} label={label} onClick={() => setAttrs({ align: value, ...(value !== "center" && attrs.width >= 100 ? { width: 50 } : {}) })}><Icon size={16} /></ToolButton>)}
    </div>
    <label className="admin-rte__field">Mô tả ảnh<input disabled={locked} maxLength={500} onChange={(event) => setAttrs({ alt: event.target.value }, false)} placeholder="Cho Google và người khiếm thị" value={attrs.alt ?? ""} /></label>
    <label className="admin-rte__field">Chú thích<input disabled={locked} maxLength={500} onChange={(event) => setAttrs({ title: event.target.value }, false)} placeholder="Hiện dưới ảnh (không bắt buộc)" value={attrs.title ?? ""} /></label>
  </div>;
}

function BannerBar({ attrs, chain, locked, setAttrs, onChangeImage }: { attrs: BannerAttrs | null; chain: Chain; locked: boolean; setAttrs: SetAttrs; onChangeImage: () => void }) {
  if (!attrs) return null;
  const opacity = bannerOpacityOf(attrs);
  return <div aria-label="Tùy chỉnh khối ảnh nền" className="admin-rte__contextbar" role="group">
    <Segmented disabled={locked} label="Lớp phủ" onChange={(overlay) => setAttrs({ overlay })} options={overlayOptions} value={attrs.overlay ?? "dark"} />
    {attrs.overlay !== "none" ? <label className="admin-rte__field admin-rte__field--range">Độ đậm lớp phủ {opacity}%<input aria-valuetext={`${opacity}%`} disabled={locked} max={bannerOpacityLimits.max} min={bannerOpacityLimits.min} onChange={(event) => setAttrs({ opacity: Number(event.target.value) })} step={5} type="range" value={opacity} /></label> : null}
    <Segmented disabled={locked} label="Chiều cao" onChange={(height) => setAttrs({ height })} options={heightOptions} value={attrs.height ?? "medium"} />
    <button className="admin-button admin-button--ghost admin-button--sm" disabled={locked} onClick={onChangeImage} type="button"><Wallpaper size={14} />Đổi ảnh nền</button>
    <button className="admin-button admin-button--ghost admin-button--sm admin-rte__danger" disabled={locked} onClick={() => chain().deleteNode("imageBanner").run()} type="button"><Trash2 size={14} />Xóa khối</button>
  </div>;
}

// Kiểm tra file nhập có nội dung (chữ hoặc ảnh).
const hasImportedContent = (html: string) => Boolean(html.replace(/<[^>]+>/g, "").trim()) || /<img/i.test(html);

function importConfirmMessage(fileName: string, imageCount: number, warnings: string[], empty: boolean) {
  const images = imageCount ? `, có ${imageCount} ảnh` : "";
  const notes = warnings.length ? ` ${warnings.join(" ")}` : "";
  return `Đã đọc “${fileName}”${images}.${notes} ${empty ? "Nhập nội dung này vào bài viết?" : "Thay toàn bộ nội dung hiện tại? Có thể bấm Hoàn tác (Ctrl+Z) nếu đổi ý."}`;
}

const errorText = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback;

/** Trình soạn thảo kiểu Word: tiêu đề, định dạng chữ, danh sách, trích dẫn, liên kết, ảnh, bảng, mẫu bài, nhập file. */
export function RichTextEditor({ value, onChange, onImportTitle, placeholder = "Bắt đầu viết nội dung…", disabled, showTemplates = true }: RichTextEditorProps) {
  const { show } = useAdminToast();
  const { confirm } = useAdminConfirm();
  const [linkDraft, setLinkDraft] = useState<string | null>(null);
  // Ô dán link YouTube: chèn video mới, hoặc đổi video đang chọn.
  const [videoDraft, setVideoDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const imageInput = useRef<HTMLInputElement>(null);
  const bannerInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const editor = useEditor({
    immediatelyRender: false,
    // Thanh công cụ đọc trạng thái trực tiếp từ editor nên cần dựng lại khi con trỏ/định dạng đổi.
    shouldRerenderOnTransaction: true,
    editable: !disabled,
    extensions: [...richTextExtensions, Placeholder.configure({ placeholder })],
    content: value ?? { type: "doc", content: [{ type: "paragraph" }] },
    onUpdate: ({ editor: current }) => onChange(current.getJSON() as RichDocument),
  });
  // `editable` của useEditor chỉ đọc lúc tạo trình soạn: khóa/mở khóa bài hay đổi quyền khi trang đang mở phải gọi setEditable thì chế độ mới đổi
  // (không thì mở khóa xong vẫn không gõ được cho tới khi tải lại trang). emitUpdate=false để không báo "có thay đổi chưa lưu".
  useEffect(() => {
    if (editor && editor.isEditable === Boolean(disabled)) editor.setEditable(!disabled, false);
  }, [editor, disabled]);

  // Khung chờ dựng đúng khung của trình soạn (thanh công cụ, vùng viết cao tối thiểu, dòng trạng thái) để phần bên dưới không bị đẩy khi trình soạn hiện ra.
  if (!editor) return <div aria-busy="true" className="admin-rte admin-rte--loading"><div aria-hidden="true" className="admin-rte__toolbar" /><div className="admin-rte__content"><div className="tiptap" /></div><div className="admin-rte__status">Đang tải trình soạn thảo…</div></div>;
  const state = editorState(editor);
  const chain = () => editor.chain().focus();
  const { imageAttrs, bannerAttrs, videoAttrs } = selectionAttrs(editor, state);
  // Ô nhập mô tả/chú thích giữ focus, nên cập nhật thuộc tính ảnh mà không kéo focus về editor.
  const setImageAttrs = (attrs: Record<string, unknown>, focus = true) => (focus ? chain() : editor.chain()).updateAttributes("image", attrs).run();
  const setBannerAttrs = (attrs: Record<string, unknown>) => chain().updateAttributes("imageBanner", attrs).run();
  const setVideoAttrs = (attrs: Record<string, unknown>, focus = true) => (focus ? chain() : editor.chain()).updateAttributes("youtube", attrs).run();
  const locked = disabled || busy !== null;

  function applyLink() {
    if (!editor || linkDraft === null) return;
    const href = linkDraft.trim();
    if (!href) chain().extendMarkRange("link").unsetLink().run();
    else if (!/^(https?:\/\/|mailto:|tel:|\/(?!\/)|#)/i.test(href)) { show("Liên kết phải bắt đầu bằng https://, mailto:, tel: hoặc / (trang trong website).", "warning"); return; }
    else chain().extendMarkRange("link").setLink({ href }).run();
    setLinkDraft(null);
  }

  function applyVideo() {
    if (!editor || videoDraft === null) return;
    const videoId = youtubeVideoId(videoDraft);
    if (!videoId) { show("Link chưa đúng dạng YouTube. Mở video trên YouTube, bấm Chia sẻ rồi sao chép link (ví dụ https://youtu.be/…).", "warning"); return; }
    if (editor.isActive("youtube")) chain().updateAttributes("youtube", { videoId }).run();
    else chain().insertContent({ type: "youtube", attrs: { videoId } }).run();
    setVideoDraft(null);
  }

  async function insertImage(file: File | undefined) {
    if (!editor || !file) return;
    setBusy("Đang tải ảnh…");
    try {
      const src = await uploadImage(file);
      chain().setImage({ src, alt: file.name.replace(/\.[^.]+$/, "") }).run();
    } catch (error) {
      show(errorText(error, "Không tải được ảnh lên."), "error");
    } finally {
      setBusy(null);
      if (imageInput.current) imageInput.current.value = "";
    }
  }

  // Chèn khối ảnh nền mới, hoặc đổi ảnh của khối đang chọn.
  async function insertBanner(file: File | undefined) {
    if (!editor || !file) return;
    setBusy("Đang tải ảnh nền…");
    try {
      const src = await uploadImage(file);
      if (editor.isActive("imageBanner")) chain().updateAttributes("imageBanner", { src }).run();
      else chain().insertContent({ type: "imageBanner", attrs: { src }, content: [
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Tiêu đề trên ảnh" }] },
        { type: "paragraph", content: [{ type: "text", text: "Một câu giới thiệu ngắn hiển thị trên nền ảnh." }] },
      ] }).run();
    } catch (error) {
      show(errorText(error, "Không tải được ảnh lên."), "error");
    } finally {
      setBusy(null);
      if (bannerInput.current) bannerInput.current.value = "";
    }
  }

  async function importFromFile(file: File | undefined) {
    if (!editor || !file) return;
    setBusy("Đang đọc file…");
    try {
      let imageCount = 0;
      const preview = await importFile(file, async () => { imageCount++; return "/media/xem-truoc"; });
      if (!hasImportedContent(preview.html)) throw new Error("File không có nội dung đọc được.");
      const warnings = preview.warnings.filter((warning) => !warning.startsWith("Đã tải"));
      setBusy(null);
      if (!(await confirm({ title: "Kiểm tra nội dung nhập", message: importConfirmMessage(file.name, imageCount, warnings, isEmptyDoc(editor)), confirmLabel: "Xác nhận nhập" }))) return;
      setBusy("Đang nhập file…");
      const result = await importFile(file, uploadImage);
      if (!hasImportedContent(result.html)) throw new Error("File không có nội dung đọc được.");
      editor.chain().focus().setContent(result.html, { emitUpdate: true }).run();
      if (result.title) onImportTitle?.(result.title);
      show(["Đã nhập nội dung từ file.", ...result.warnings].join(" "), result.warnings.some((warning) => warning.startsWith("Bỏ")) ? "warning" : "success");
    } catch (error) {
      show(errorText(error, "Không đọc được file."), "error");
    } finally {
      setBusy(null);
      if (fileInput.current) fileInput.current.value = "";
    }
  }

  async function insertTemplate(id: string) {
    const template = contentTemplates.find((item) => item.id === id);
    if (!editor || !template) return;
    if (isEmptyDoc(editor)) editor.chain().focus().setContent(template.html, { emitUpdate: true }).run();
    else chain().insertContent(template.html).run();
  }

  const libraryActions: Partial<Record<ContentLibraryValue, () => void>> = {
    image: () => imageInput.current?.click(),
    banner: () => bannerInput.current?.click(),
    video: () => setVideoDraft(""),
    table: () => chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
    quote: () => chain().toggleBlockquote().run(),
    divider: () => chain().setHorizontalRule().run(),
  };

  function pickFromLibrary(value: ContentLibraryValue) {
    if (value.startsWith("template:")) void insertTemplate(value.slice("template:".length));
    else if (Object.hasOwn(libraryActions, value)) libraryActions[value]?.();
  }

  return <div className={disabled ? "admin-rte admin-rte--disabled" : "admin-rte"}>
    <EditorToolbar chain={chain} locked={locked} onBanner={() => bannerInput.current?.click()} onFile={() => fileInput.current?.click()} onImage={() => imageInput.current?.click()} onLink={() => setLinkDraft(editor.getAttributes("link").href ?? "https://")} onPick={pickFromLibrary} onVideo={() => setVideoDraft(videoAttrs ? youtubeWatchUrl(videoAttrs.videoId) : "")} showTemplates={showTemplates} state={state} />
    <DraftBar applyLabel="Áp dụng" label="Địa chỉ liên kết" onApply={applyLink} onChange={setLinkDraft} placeholder="https://… hoặc /trang-trong-website" value={linkDraft} />
    <DraftBar applyLabel={state.video ? "Đổi video" : "Chèn video"} label="Link video YouTube" onApply={applyVideo} onChange={setVideoDraft} placeholder="Dán link YouTube: https://www.youtube.com/watch?v=… hoặc https://youtu.be/…" value={videoDraft} />
    <VideoBar attrs={videoAttrs} chain={chain} locked={locked} onChangeLink={setVideoDraft} setAttrs={setVideoAttrs} />
    <ImageBar attrs={imageAttrs} locked={locked} setAttrs={setImageAttrs} />
    <BannerBar attrs={bannerAttrs} chain={chain} locked={locked} onChangeImage={() => bannerInput.current?.click()} setAttrs={setBannerAttrs} />
    <EditorContent className="admin-rte__content" editor={editor} />
    <div className="admin-rte__status">{busy ?? `Khoảng ${state.words} từ`} · Dán từ Word/Google Docs giữ được tiêu đề, đậm/nghiêng, danh sách, bảng.</div>
    <input accept={imageMediaAccept} hidden onChange={(event) => void insertImage(event.target.files?.[0])} ref={imageInput} type="file" />
    <input accept={imageMediaAccept} hidden onChange={(event) => void insertBanner(event.target.files?.[0])} ref={bannerInput} type="file" />
    <input accept={importAccept} hidden onChange={(event) => void importFromFile(event.target.files?.[0])} ref={fileInput} type="file" />
  </div>;
}
