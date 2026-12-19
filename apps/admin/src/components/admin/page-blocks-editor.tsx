"use client";
import { BuilderItemsTree } from "./builder-items-tree";
import { blockBodyMode, blockBodyTabs, currentBlockTab, type BlockTab } from "./block-body-tabs";
import { cardStyleWarning, type CardStyle } from "./card-style-warning";
import { useBuilderCanvasSelection, useBuilderItemFilter } from "./ui/use-builder-canvas";
import { blockGroups, duplicateBlock, libraryBlock, libraryBlockOptions, newBlock, newColumnItem } from "./page-block-factory";
import { builderItemCollections, builderItemLabel, replaceBuilderItems, type BuilderItemSelection } from "./ui/builder-item-model";
import { RichTextEditor } from "./rich-text/rich-text-editor";
import { plainTextToRichDocument, richPlainText } from "@iorder/shared/server/shared/rich-text";

import { AlignCenter, AlignLeft, AlignRight, ChevronLeft, ChevronRight, CopyPlus, Eye, EyeOff, GripVertical, LayoutTemplate, Lock, LockOpen, Palette, PanelLeft, PanelTop, PencilLine, Trash2 } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { collectionPostTypes, collectionSources, heroToneOf, type CollectionListLayout, type CollectionPostType, type CollectionSource, type ColumnItem, type ItemAlign, type HeroTone, type PageBlock } from "@iorder/shared/server/pages/pages.contract";
import { isDarkColor } from "@iorder/shared/server/pages/block-layout";
import { youtubeEmbedUrl, youtubeVideoId } from "@iorder/shared/server/shared/youtube";
import { settingLinkHref, settingLinkKey, settingLinkOptions, type SettingLinkKey } from "@iorder/shared/server/pages/setting-links";

import { BlockAppearanceFields, ColorPicker, colorSwatches, defaultAppearance } from "./block-appearance-fields";
import { MediaPicker } from "./media-picker";
import { useAdminConfirm } from "./ui/admin-confirm-dialog";
import { AdminStatusBadge } from "./ui/admin-feedback";
import { AdminHelpTip, AdminHintedField } from "./ui/admin-help-tip";
import { reorder, useDragReorder } from "./ui/use-drag-reorder";
import { LayoutPicker, cardStylePreviews, collectionLayoutPreviews, heroLayoutPreviews, type LayoutOption } from "./ui/layout-picker";
import { BlockLibrary } from "./ui/block-library";
import { AdminListEditor, AdminListRowControls, moveListItem } from "./ui/admin-list-editor";
import { IconPicker } from "./ui/icon-picker";
import { AdminSelect } from "./ui/admin-select";
import { AdminCheckbox } from "./ui/admin-checkbox";

type BlockType = PageBlock["type"];
type CardBlock = Extract<PageBlock, { type: "features" | "industries" | "ecosystem" | "process" }>;
type Action = { label: string; href: string };

type PageBlockPreset = {
  description: string;
  id: string;
  label: string;
  types: BlockType[];
};

// Mẫu chỉ ghép các thành phần đã có schema/render sẵn: thêm nhanh mà không tạo dữ liệu đặc biệt hay migration.
const pageBlockPresets: ReadonlyArray<PageBlockPreset> = [
  { id: "introduction", label: "Trang giới thiệu", description: "Phần đầu, ảnh + chữ, lợi ích và lời kêu gọi liên hệ.", types: ["hero", "media_text", "features", "cta"] },
  { id: "sales", label: "Trang bán hàng", description: "Phần đầu, lợi ích, bảng giá, câu hỏi và form tư vấn.", types: ["hero", "features", "pricing", "faq", "lead_form"] },
  { id: "catalog", label: "Trang danh mục", description: "Phần đầu, nội dung theo nhóm, danh sách tự cập nhật và CTA.", types: ["hero", "grouped_list", "collection_list", "cta"] },
  { id: "trust", label: "Trang tạo niềm tin", description: "Phần đầu, số liệu, logo đối tác, đánh giá và CTA.", types: ["hero", "stats", "partners", "testimonials", "cta"] },
  { id: "long-form", label: "Trang nội dung chuyên sâu", description: "Phần đầu, ảnh + chữ, bài viết, video, câu hỏi và CTA.", types: ["hero", "media_text", "rich_text", "video", "faq", "cta"] },
  { id: "resources", label: "Trang tài liệu", description: "Phần đầu, giới thiệu, danh sách nội dung, form nhận tư vấn và CTA.", types: ["hero", "rich_text", "collection_list", "lead_form", "cta"] },
];

// `legacy`: loại cũ vẫn sửa được trên trang đã lưu, nhưng không cho thêm mới (dùng "Danh sách nội dung").
const blockOptions: ReadonlyArray<{ value: BlockType; label: string; description: string; group: (typeof blockGroups)[number] | ""; legacy?: boolean }> = [
  { value: "hero", label: "Phần đầu trang", description: "Tiêu đề lớn và nút; 5 kiểu: chữ – ảnh, ảnh nền tràn màn hình, trượt nhiều ảnh…", group: "Mở đầu" },
  { value: "media_text", label: "Ảnh + chữ", description: "Ảnh một bên, tiêu đề, mô tả, danh sách ✓ và nút bên kia. Xếp nhiều khối xen kẽ trái/phải.", group: "Giới thiệu" },
  { value: "features", label: "Lưới thẻ", description: "Thẻ gọn, thẻ ảnh hoặc 1 thẻ lớn + 4 thẻ nhỏ: tính năng, lợi ích, các mảng sản phẩm… Đặt nền tối thì thành hai cột.", group: "Giới thiệu" },
  { value: "industries", label: "Lĩnh vực áp dụng (cũ)", description: "", group: "", legacy: true },
  { value: "ecosystem", label: "Hệ sinh thái (cũ)", description: "", group: "", legacy: true },
  { value: "columns", label: "Nhiều cột", description: "Tự dựng bố cục 2–4 cột: mỗi cột xếp tiêu đề, đoạn văn, ảnh, nút hoặc danh sách ✓.", group: "Bố cục" },
  { value: "process", label: "Quy trình", description: "Các bước thực hiện theo thứ tự.", group: "Giới thiệu" },
  { value: "grouped_list", label: "Danh sách theo nhóm", description: "Thẻ theo nhóm (nhóm ngành, nhóm thiết bị…), mỗi thẻ là danh sách mục ngắn có biểu tượng, liên kết và một nút.", group: "Sản phẩm & giải pháp" },
  { value: "stats", label: "Số liệu nổi bật", description: "Các con số kèm nhãn ngắn.", group: "Tạo niềm tin" },
  { value: "collection_list", label: "Danh sách nội dung", description: "Bài viết, sản phẩm, thiết bị… tự cập nhật khi có nội dung mới; giới hạn số mục thì có nút “Xem tất cả”.", group: "Sản phẩm & giải pháp" },
  { value: "pricing", label: "Bảng giá", description: "1–4 gói: giá, danh sách tính năng, nút; gói nổi bật được làm to.", group: "Sản phẩm & giải pháp" },
  { value: "testimonials", label: "Cảm nhận khách hàng", description: "Lấy từ mục Đối tác & Đánh giá.", group: "Tạo niềm tin" },
  { value: "bank_accounts", label: "Tài khoản ngân hàng", description: "Hiện tài khoản công ty (nhập ở Thông tin website), có nút sao chép số tài khoản.", group: "Chuyển đổi" },
  { value: "partners", label: "Logo đối tác, khách hàng", description: "Lấy từ mục Đối tác & Đánh giá; từ 8 logo tự chạy thành dải ngang.", group: "Tạo niềm tin" },
  { value: "cta", label: "Kêu gọi hành động", description: "Một dòng tiêu đề và một nút.", group: "Chuyển đổi" },
  { value: "lead_form", label: "Biểu mẫu nhận tư vấn", description: "Form ngắn gửi về Khách hàng tiềm năng, kèm hotline/email từ Cài đặt và lối tắt Đăng ký dùng thử.", group: "Chuyển đổi" },
  { value: "faq", label: "Câu hỏi thường gặp", description: "Danh sách câu hỏi và trả lời.", group: "Chuyển đổi" },
  { value: "rich_text", label: "Đoạn văn bản", description: "Tiêu đề và nội dung chữ tự do.", group: "Văn bản & hình ảnh" },
  { value: "image", label: "Hình ảnh", description: "Một ảnh từ thư viện media, kèm chú thích.", group: "Văn bản & hình ảnh" },
  { value: "video", label: "Video YouTube", description: "Dán link YouTube, video nhúng khung 16:9 kèm tiêu đề và chú thích. Trong bài viết dùng nút ▶ trên thanh soạn thảo.", group: "Văn bản & hình ảnh" },
  { value: "featured_posts", label: "Bài viết nổi bật (cũ)", description: "", group: "", legacy: true },
  { value: "download_list", label: "Danh sách tải về (cũ)", description: "", group: "", legacy: true },
];

// Trang danh sách (tin tức, thiết bị…) chỉ cần khối phục vụ việc đọc danh sách; khối giới thiệu kiểu trang chủ để ở trang thường.
const listingBlockTypes: ReadonlySet<BlockType> = new Set(["collection_list", "rich_text", "image", "video", "stats", "faq", "cta", "lead_form", "testimonials", "partners"]);

export function blockLabel(type: BlockType) {
  return blockOptions.find((option) => option.value === type)?.label ?? type;
}

function blockDisplayName(block: PageBlock) {
  return block.appearance?.adminLabel?.trim() || blockLabel(block.type);
}

// Ghép các phần có chữ (bỏ phần trống) bằng dấu chấm giữa.
const joinParts = (...parts: Array<string | null | undefined>) => parts.filter(Boolean).join(" · ");

function heroSummary(block: Extract<PageBlock, { type: "hero" }>) {
  return `${heroLayoutOptions.find((option) => option.value === block.data.layout)?.label ?? ""} · ${block.data.title}`;
}
function richTextSummary(block: Extract<PageBlock, { type: "rich_text" }>) {
  return block.data.heading ?? (typeof block.data.body === "string" ? block.data.body : richPlainText(block.data.body)).slice(0, 80);
}
function imageSummary(block: Extract<PageBlock, { type: "image" }>) {
  return block.data.alt ?? block.data.caption ?? (block.data.mediaId ? "Đã chọn ảnh" : "Chưa chọn ảnh");
}
function videoSummary(block: Extract<PageBlock, { type: "video" }>) {
  return block.data.title ?? block.data.caption ?? (youtubeVideoId(block.data.url) ? block.data.url : "Chưa có link video");
}

// Dòng tóm tắt khi khối đang gập, để nhìn được cả trang mà không mở từng khối.
export function blockSummary(block: PageBlock) {
  switch (block.type) {
    case "hero": return heroSummary(block);
    case "stats": return block.data.title ?? `${block.data.items.length} số liệu`;
    case "rich_text": return richTextSummary(block);
    case "image": return imageSummary(block);
    case "video": return videoSummary(block);
    case "collection_list": return joinParts(collectionSources.find((source) => source.value === block.data.source)?.label, block.data.title);
    case "lead_form": return block.data.title;
    case "columns": return joinParts(`${block.data.columns.length} cột`, block.data.title);
    case "cta": return block.data.title;
    case "process": return joinParts(block.data.cardStyle === "stepper" ? "Trượt từng bước" : null, block.data.title);
    case "features":
    case "industries":
    case "ecosystem": return joinParts(cardStyleOptions.find(option => option.value === (block.data.cardStyle ?? "compact"))?.label, block.data.title);
    default: return "title" in block.data ? block.data.title ?? "" : "";
  }
}

/** Bản sao danh sách với một mục được vá vài trường — thay cho map lặp lại ở mọi danh sách con. */
function patchAt<T>(items: T[], index: number, patch: Partial<T>): T[] {
  return items.map((item, itemIndex) => itemIndex === index ? { ...item, ...patch } : item);
}

// Dời mục đi `delta` vị trí (kéo thả có thể đi nhiều bước một lần; phím tắt đi một bước).
function changePosition<T>(items: T[], index: number, delta: number) {
  return moveListItem(items, index, delta);
}

// `field`: mã trường (khóa dữ liệu) để canvas chỉ đúng ô này khi bấm vào chữ tương ứng trên trang (data-field ↔ data-builder-field).
function Field({ label, value, onChange, multiline = false, type = "text", min, field }: { label: string; value: string; onChange: (value: string) => void; multiline?: boolean; type?: "text" | "url" | "number"; min?: number; field?: string }) {
  return <label className="admin-field" data-field={field}>{label}{multiline ? <textarea className="min-h-24" value={value} onChange={event => onChange(event.target.value)} /> : <input type={type} min={min} value={value} onChange={event => onChange(event.target.value)} />}</label>;
}

function NullableField({ label, value, onChange, multiline = false, type = "text", field }: { label: string; value: string | null; onChange: (value: string | null) => void; multiline?: boolean; type?: "text" | "url"; field?: string }) {
  return <Field field={field} label={label} value={value ?? ""} multiline={multiline} type={type} onChange={next => onChange(next === "" ? null : next)} />;
}

function NumberField({ label, value, onChange, max, field }: { label: string; value: number; onChange: (value: number) => void; max?: number; field?: string }) {
  return <Field field={field} label={label} type="number" min={1} value={String(value)} onChange={next => onChange(Math.max(1, Math.min(max ?? Number.MAX_SAFE_INTEGER, Number(next) || 1)))} />;
}

/** Bộ ba Dòng giới thiệu · Tiêu đề · Mô tả lặp ở hầu hết loại khối; bỏ prop `description` với khối không có mô tả. */
type IntroPatch = { eyebrow?: string | null; title?: string; description?: string | null };
function IntroFields({ eyebrow, title, description, onPatch }: { eyebrow: string | null; title: string; description?: string | null; onPatch: (patch: IntroPatch) => void }) {
  return <>
    <div className="contents" data-field="eyebrow"><NullableField label="Dòng giới thiệu" value={eyebrow} onChange={eyebrow => onPatch({ eyebrow })} /></div>
    <div className="contents" data-field="title"><Field label="Tiêu đề" value={title} onChange={title => onPatch({ title })} /></div>
    {description !== undefined ? <div className="contents" data-field="description"><NullableField label="Mô tả" multiline value={description} onChange={description => onPatch({ description })} /></div> : null}
  </>;
}

// `hint`: lời giải thích cố định của nhóm, chỉ hiện ở biểu tượng ⓘ cạnh tên nhóm (rê chuột/focus); cảnh báo và trạng thái vẫn để hiện sẵn.
function Section({ title, children, field, hint }: { title: string; children: ReactNode; field?: string; hint?: ReactNode }) {
  return <fieldset className="admin-block-group" data-builder-collection={title} data-field={field}><legend>{title}</legend>{children}{hint ? <AdminHelpTip className="admin-help-tip--corner" label="Giải thích nhóm này">{hint}</AdminHelpTip> : null}</fieldset>;
}

/**
 * Một mục trong danh sách lặp (ảnh, khối, thẻ, gói, nhóm…). Dòng đầu có số thứ tự, tên loại
 * để phân biệt nhanh; nội dung nhập chỉ xuất hiện trong trường chỉnh sửa, không lặp trong tiêu đề.
 */
function ListItem({ noun, number, index, length, onMove, onDelete, children, field }: { noun: string; number?: number; summary?: string | null; index: number; length: number; onMove?: (delta: number) => void; onDelete?: () => void; children: ReactNode; field?: string }) {
  const order = number ?? index + 1;
  return <section aria-label={`${noun} ${order}`} className="admin-list-item" data-builder-item={index} data-field={field}>
    <div className="admin-list-item__head">
      <span aria-hidden="true" className="admin-list-item__index">{order}</span>
      <span className="admin-list-item__title"><strong>{noun}</strong></span>
      {onMove && onDelete ? <AdminListRowControls index={index} label={`${noun.toLowerCase()} ${order}`} length={length} onMove={onMove} onRemove={onDelete} /> : null}
    </div>
    {children}
  </section>;
}

function ActionFields({ title, value, onChange, optional = true, field }: { title: string; value: Action | null; onChange: (value: Action | null) => void; optional?: boolean; field?: string }) {
  const active = value !== null;
  return <Section field={field} title={title}>{optional ? <label className="flex items-center gap-2"><input type="checkbox" checked={active} onChange={event => onChange(event.target.checked ? { label: "Xem thêm", href: "/contact" } : null)} />Hiển thị nút này</label> : null}{active ? <ActionTarget value={value} onChange={onChange} /> : null}</Section>;
}

// Nút dẫn tới đường dẫn tự nhập hoặc tới một liên kết trong Cài đặt (lưu mã `setting:trial`, website tự đổi sang địa chỉ hiện tại).
function ActionTarget({ value, onChange }: { value: Action; onChange: (value: Action) => void }) {
  const settingKey = settingLinkKey(value.href);
  const setTarget = (target: string) => onChange({ ...value, href: target === "custom" ? "/contact" : settingLinkHref(target as SettingLinkKey) });
  return <><div className="admin-form-grid"><Field label="Nhãn nút" value={value.label} onChange={label => onChange({ ...value, label })} /><AdminHintedField hint={settingKey ? "Địa chỉ lấy từ Cài đặt › Liên kết ngoài, đổi ở đó là mọi nút cùng loại đổi theo. Chưa nhập địa chỉ thì nút dẫn về trang Liên hệ." : undefined} label="Dẫn tới"><label className="admin-field">Dẫn tới<select value={settingKey ?? "custom"} onChange={event => setTarget(event.target.value)}><option value="custom">Đường dẫn tự nhập</option>{settingLinkOptions.map(option => <option key={option.key} value={option.key}>{option.label} (theo Cài đặt)</option>)}</select></label></AdminHintedField></div>
    {settingKey ? null : <Field label="Đường dẫn (ví dụ /contact hoặc https://...)" value={value.href} onChange={href => onChange({ ...value, href })} />}</>;
}

const cardStyleOptions: ReadonlyArray<LayoutOption<CardStyle>> = [
  { value: "compact", label: "Thẻ gọn", hint: "Biểu tượng nhỏ, tiêu đề, mô tả. Có thẻ nào chọn ảnh thì cả lưới tự thành thẻ ảnh. Đặt nền “Tối” thì website vẽ thành hai cột: tiêu đề bên trái, các ý bên phải (hợp với “Vì sao chọn chúng tôi”).", preview: cardStylePreviews.compact },
  { value: "visual", label: "Thẻ ảnh", hint: "Ảnh ngang sát mép trên mỗi thẻ; thẻ chưa có ảnh hiện biểu tượng lớn trên nền xanh nhạt.", preview: cardStylePreviews.visual },
  { value: "gallery", label: "Ảnh cửa hàng thực tế", hint: "Lưới ảnh các cửa hàng đang dùng: tên và mô tả (loại hình, khu vực) đè ở chân ảnh; từ 5 ảnh thì ảnh đầu to gấp đôi. Mỗi thẻ có thể thêm nhiều ảnh (tự đổi). Hợp thay cho phần đánh giá khách hàng.", preview: cardStylePreviews.gallery },
  { value: "slider", label: "Dải ảnh trượt tự động", hint: "Một hàng ảnh (3 ảnh trên máy tính, 2 trên máy tính bảng, 1 trên điện thoại) tự trượt sang ảnh kế tiếp rồi quay về đầu. Rê chuột hoặc Tab vào ảnh thì dải dừng và hiện tên, mô tả (nội dung chỉ hiện khi rê chuột; cảm ứng luôn hiện). Mỗi thẻ dùng ảnh đầu tiên; thẻ có đường dẫn thì bấm được cả ảnh. Có nút tạm dừng, trước/sau và chấm chuyển ảnh. Hợp để thay phần đánh giá bằng ảnh cửa hàng thực tế, từ 4 thẻ trở lên.", preview: cardStylePreviews.slider },
  { value: "mosaic", label: "Ảnh ghép", hint: "Các ô ảnh lớn xếp hai hàng (hàng trên ít ô hơn nên rộng hơn: 5 thẻ = 2 + 3), tiêu đề đè lên ảnh. Rê chuột vào ô thì hiện mô tả và “Xem thêm”; mô tả nhiều dòng thành danh sách các ý (mỗi dòng một ý, hợp để liệt kê sản phẩm con). Ảnh JPG phủ kín ô; ảnh PNG/WebP nền trong suốt (ảnh sản phẩm) được đặt to ở góc ô trên nền xanh thương hiệu đặc, hoặc màu riêng của thẻ. Hợp 2–8 thẻ cho phần Hệ sinh thái.", preview: cardStylePreviews.mosaic },
  { value: "document", label: "Giấy tờ & chứng nhận", hint: "Thẻ trắng có ảnh bản chụp giấy tờ trong khung nhạt, tiêu đề kèm mũi tên và một dòng mô tả ngắn (ví dụ “Xem giấy chứng nhận”). Bấm thẻ thì ảnh lớn mở ngay trên trang (có nút xem ảnh gốc, chuyển giữa các giấy tờ); thẻ có đường dẫn (ví dụ tệp PDF) thì dẫn tới đường dẫn đó. Mỗi thẻ dùng ảnh đầu tiên, nên chọn ảnh đứng, rộng từ 1200px. Hợp giấy chứng nhận, giấy phép, công văn hợp tác.", preview: cardStylePreviews.document },
  { value: "document_slider", label: "Giấy tờ trượt (ảnh lớn)", hint: "Mỗi giấy tờ là một tấm giấy lớn tỉ lệ đứng, tiêu đề đậm trong thanh trắng ngay bên dưới (mô tả ngắn nếu có). Hiện 3 tờ cùng lúc trên máy tính, 2 trên máy tính bảng, 1 trên điện thoại; tự trượt sang tờ kế, có mũi tên, vuốt được. Bấm tờ giấy thì ảnh đầy đủ mở ngay trên trang (toàn màn hình, chuyển giữa các giấy tờ). Hợp khi có ít giấy tờ quan trọng cần khách đọc rõ, đặt trên ảnh nền cho đẹp: chọn ảnh nền ở “Giao diện”. Mỗi thẻ dùng ảnh đầu tiên, nên chọn ảnh đứng, rộng từ 1200px.", preview: cardStylePreviews.document_slider },
  { value: "orbit", label: "Hệ sinh thái quỹ đạo", hint: "Vòng tròn thương hiệu (logo trong Cài đặt) ở giữa, các thẻ xếp quanh: biểu tượng, tên, mô tả, “Xem thêm” và ảnh sản phẩm. Dùng ảnh PNG/WebP nền trong suốt cho đẹp. Hợp 3–6 thẻ; số thẻ lẻ thì thẻ đầu nằm trên cùng.", preview: cardStylePreviews.orbit },
  { value: "network", label: "Sơ đồ kết nối", hint: "Nút trung tâm iOrder nối xuống từng thẻ, các thẻ nối với nhau bằng đường kẻ có chấm sáng chạy — thể hiện các phần liên thông và truyền dữ liệu cho nhau. Hợp với phần Hệ sinh thái; cần từ 2 thẻ.", preview: cardStylePreviews.network },
  { value: "bento", label: "Thẻ lớn nổi bật", hint: "Thẻ 1 to bên trái (ảnh lớn phía trên, tiêu đề to), 4 thẻ nhỏ xếp hai cột bên phải. Cần đúng 5 thẻ; hợp với phần giới thiệu các mảng sản phẩm.", preview: cardStylePreviews.bento },
];

function CardStyleField({ block, onChange }: { block: CardBlock; onChange: (block: PageBlock) => void }) {
  const style = block.data.cardStyle ?? "compact";
  const warning = cardStyleWarning(style, block.data.items);
  // Nền "Tối" hoặc màu tự chọn đủ tối (website dùng chữ trắng) cùng một cách vẽ.
  const dark = block.appearance?.tone === "dark" || (block.appearance?.tone === "custom" && Boolean(block.appearance.backgroundColor && isDarkColor(block.appearance.backgroundColor)));
  return <>
    <LayoutPicker label="Kiểu thẻ" name={`card-style-${useId()}`} note={dark && style !== "compact" ? "Trên nền tối, chỉ kiểu “Thẻ gọn” (không ảnh) mới vẽ thành hai cột; kiểu này vẫn hiện thành hàng thẻ." : undefined} onChange={cardStyle => onChange({ ...block, data: { ...block.data, cardStyle } })} options={cardStyleOptions} value={style} />
    {warning ? <p className="admin-help admin-text-warning">{warning}</p> : null}
  </>;
}

// `bento`: ghi rõ thẻ 1 là thẻ lớn để người vận hành biết nên đặt nội dung chính và ảnh đẹp nhất ở đâu.
// Màu nền riêng của một thẻ con (thẻ lưới, gói giá, nhóm); "Mặc định" = thẻ trắng.
function CardColor({ value, onChange, disabled }: { value: string | null | undefined; onChange: (value: string | null) => void; disabled?: boolean }) {
  return <div className="admin-field"><ColorPicker allowNone disabled={disabled} hint={value ? isDarkColor(value) ? "Màu tối: chữ trong thẻ tự chuyển sang trắng." : "Màu sáng: chữ đậm như bình thường." : undefined} label="Màu nền thẻ" onChange={onChange} value={value ?? null} /></div>;
}

function CardItemsEditor({ items, onChange, showIcons, showImages = showIcons, imageHint, disabled, onUploadingChange, bento = false }: { items: CardBlock["data"]["items"]; onChange: (items: CardBlock["data"]["items"]) => void; showIcons: boolean; showImages?: boolean; imageHint?: string; disabled?: boolean; onUploadingChange: (pending: boolean) => void; bento?: boolean }) {
  return <Section title={`Các thẻ (${items.length})`}>{items.map((item, index) => <ListItem index={index} key={index} length={items.length} noun="Thẻ" onDelete={() => onChange(items.filter((_, itemIndex) => itemIndex !== index))} onMove={direction => onChange(changePosition(items, index, direction))} summary={bento && index === 0 ? `Thẻ lớn · ${item.title}` : item.title}>{showIcons ? <div className="admin-field" data-field="icon">Biểu tượng (để trống: hiện số thứ tự)<IconPicker label={`Biểu tượng thẻ ${index + 1}`} onChange={icon => onChange(patchAt(items, index, { icon }))} value={item.icon ?? null} /></div> : null}{showImages ? <BlockImagesField disabled={disabled} hint={imageHint ?? (showIcons ? "Không bắt buộc. Có ảnh thì thẻ hiện thành thẻ ảnh (ảnh ngang, tỉ lệ 16:10, rộng từ 800px); không có ảnh thì dùng biểu tượng." : "Ảnh minh họa hiện bên phải khi chọn bước này (ảnh chụp màn hình thao tác, ảnh ngang tỉ lệ 16:10, rộng từ 800px). Không bắt buộc.")} ids={[item.mediaId ?? "", ...(item.extraMediaIds ?? [])]} label={`Ảnh thẻ ${index + 1}`} onChange={ids => onChange(patchAt(items, index, { mediaId: ids[0] || null, extraMediaIds: ids.slice(1) }))} onUploadingChange={onUploadingChange} /> : null}<div className="admin-form-grid"><Field field="title" label="Tiêu đề" value={item.title} onChange={title => onChange(patchAt(items, index, { title }))} /><NullableField field="href" label="Đường dẫn (ví dụ /contact hoặc https://...)" value={item.href} onChange={href => onChange(patchAt(items, index, { href }))} /></div><Field field="description" label="Mô tả" multiline value={item.description} onChange={description => onChange(patchAt(items, index, { description }))} />{showIcons ? <CardColor disabled={disabled} onChange={background => onChange(patchAt(items, index, { background }))} value={item.background} /> : null}</ListItem>)}<button type="button" onClick={() => onChange([...items, { title: "Mục mới", description: "Mô tả", href: null }])}>Thêm mục</button></Section>;
}

type HeroBlock = Extract<PageBlock, { type: "hero" }>;

// Ảnh trượt/ảnh thêm chưa chọn ảnh vẫn giữ trong form để chọn tiếp, nhưng bỏ khi lưu (schema bắt buộc mediaId).
// Ô ảnh đầu bị bỏ trống thì ảnh kế tiếp lên thay.
export function withoutEmptyHeroSlides(blocks: PageBlock[]): PageBlock[] {
  // Bỏ ô ảnh còn trống của một bộ ảnh (ảnh đầu là `mediaId`, các ảnh sau là `extraMediaIds`); ô đầu trống thì ảnh kế tiếp lên thay.
  const pack = (first: string | null | undefined, extra: ReadonlyArray<string> | undefined) => { const ids = [first ?? "", ...(extra ?? [])].filter(Boolean); return { mediaId: ids[0] ?? null, extraMediaIds: ids.slice(1) }; };
  return blocks.map(block => {
    if (block.type === "features" || block.type === "industries" || block.type === "ecosystem" || block.type === "process") return { ...block, data: { ...block.data, items: block.data.items.map(item => ({ ...item, ...pack(item.mediaId, item.extraMediaIds) })) } };
    if (block.type === "columns") return { ...block, data: { ...block.data, columns: block.data.columns.map(column => ({ ...column, items: column.items.map(item => item.kind === "image" ? { ...item, ...pack(item.mediaId, item.extraMediaIds) } : item) })) } };
    if (block.type === "media_text") {
      const images = [block.data.mediaId ?? "", ...(block.data.extraMediaIds ?? [])].filter(Boolean);
      return { ...block, data: { ...block.data, mediaId: images[0] ?? null, extraMediaIds: images.slice(1) } };
    }
    if (block.type === "image") {
      const images = [block.data.mediaId, ...(block.data.extraMediaIds ?? [])].filter(Boolean);
      return { ...block, data: { ...block.data, mediaId: images[0] ?? "", extraMediaIds: images.slice(1) } };
    }
    if (block.type !== "hero") return block;
    const images = heroImages(block.data).filter(Boolean);
    // Khối nội dung trượt chưa có tiêu đề bị bỏ khi lưu (form đã cảnh báo).
    return { ...block, data: { ...block.data, slides: block.data.slides.filter(slide => slide.mediaId), mediaId: images[0] ?? null, extraMediaIds: images.slice(1), panels: (block.data.panels ?? []).filter(panel => panel.title.trim()).map(panel => ({ ...panel, ...pack(panel.mediaId, panel.extraMediaIds) })) } };
  });
}
const maxHeroImages = 8;
function heroImages(data: HeroBlock["data"]) {
  // Dữ liệu cũ có thể chưa có `extraMediaIds`.
  return [data.mediaId ?? "", ...(data.extraMediaIds ?? [])];
}
type HeroLayout = HeroBlock["data"]["layout"];
export const heroLayoutOptions: ReadonlyArray<LayoutOption<HeroLayout>> = [
  { value: "split", label: "Chữ trái, ảnh phải", hint: "Tiêu đề và nút bên trái, ảnh sản phẩm bên phải. Hợp với giới thiệu phần mềm.", preview: heroLayoutPreviews.split },
  { value: "split_reverse", label: "Ảnh trái, chữ phải", hint: "Như kiểu trên nhưng ảnh nằm bên trái.", preview: heroLayoutPreviews.split_reverse },
  { value: "background", label: "Ảnh nền tràn màn hình", hint: "Ảnh phủ kín bề ngang, chữ đè lên. Có lớp phủ trắng, xanh biển nhạt hoặc tối (chữ trắng) để chữ dễ đọc. Hợp với ảnh không gian, công trình.", preview: heroLayoutPreviews.background },
  { value: "slider", label: "Trượt nhiều ảnh", hint: "Nhiều ảnh tự chuyển, có mũi tên và chấm. Mỗi ảnh có thể kèm chữ và nút riêng, hoặc dùng ảnh banner đã có sẵn chữ.", preview: heroLayoutPreviews.slider },
  { value: "centered", label: "Chữ ở giữa", hint: "Tiêu đề căn giữa, ảnh (nếu có) nằm bên dưới. Hợp với trang ngắn, trang giới thiệu.", preview: heroLayoutPreviews.centered },
];
const heroImageHints: Record<Exclude<HeroLayout, "slider">, { label: string; hint: string }> = {
  split: { label: "Ảnh bên phải (tùy chọn)", hint: "Hiện bên phải tiêu đề trên máy tính, phía dưới trên điện thoại. Nên dùng ảnh ngang hoặc ảnh nền trong suốt, rộng từ 1200px." },
  split_reverse: { label: "Ảnh bên trái (tùy chọn)", hint: "Hiện bên trái tiêu đề trên máy tính, phía trên trên điện thoại. Rộng từ 1200px." },
  background: { label: "Ảnh nền", hint: "Ảnh ngang, rộng từ 1920px. Phần giữa-trái nên thoáng để chữ dễ đọc." },
  centered: { label: "Ảnh bên dưới chữ (tùy chọn)", hint: "Ảnh ngang hiện dưới tiêu đề, ví dụ ảnh chụp màn hình sản phẩm." },
};

// Màu nền phần đầu trang; với kiểu ảnh nền là màu lớp phủ lên ảnh (nền sáng thì chữ đậm, nền tối thì chữ trắng).
// "Màu tự chọn…" lưu ở vỏ chung (appearance.tone = custom + backgroundColor): màu tối thì chữ, nút và menu phía trên tự chuyển sáng.
function HeroToneField({ block, onChange, disabled }: { block: HeroBlock; onChange: (block: PageBlock) => void; disabled?: boolean }) {
  const data = block.data;
  const background = data.layout === "background";
  const slider = data.layout === "slider";
  const appearance = { ...defaultAppearance, ...block.appearance };
  const custom = appearance.tone === "custom";
  const color = appearance.backgroundColor ?? colorSwatches[1].value;
  function choose(value: string) {
    if (value === "custom") onChange({ ...block, appearance: { ...appearance, tone: "custom", backgroundColor: color } });
    else onChange({ ...block, data: { ...data, tone: value as HeroTone }, appearance: { ...appearance, tone: "auto" } });
  }
  return <div className="admin-field">
    <label className="admin-field">{background ? "Lớp phủ lên ảnh" : "Màu nền"}<AdminSelect disabled={disabled} onChange={event => choose(event.target.value)} value={custom ? "custom" : heroToneOf(data)}>
      <option value="light">{background ? "Trắng (chữ đậm)" : "Trắng"}</option>
      <option value="tinted">{background ? "Xanh biển nhạt (chữ đậm)" : "Xanh biển nhạt"}</option>
      {background || slider ? <option value="dark">Tối (chữ trắng)</option> : null}
      <option value="custom">Màu tự chọn…</option>
    </AdminSelect></label>
    {custom ? <>
      <ColorPicker disabled={disabled} hint={`${isDarkColor(color) ? "Màu tối: chữ, nút và menu phía trên tự chuyển sang màu sáng." : "Màu sáng: chữ đậm như bình thường."}${background ? " Độ đậm lớp phủ chỉnh ở mục Giao diện phần đầu trang bên dưới." : ""}`} label={background ? "Màu lớp phủ" : "Màu nền tự chọn"} onChange={next => onChange({ ...block, appearance: { ...appearance, tone: "custom", backgroundColor: next ?? color } })} value={color} />
    </> : null}
  </div>;
}

// Ảnh của các kiểu chữ – ảnh, ảnh nền, chữ ở giữa: ô đầu là `mediaId`, các ô sau là `extraMediaIds`.
function HeroImagesFields({ data, set, disabled, onUploadingChange }: { data: HeroBlock["data"]; set: (patch: Partial<HeroBlock["data"]>) => void; disabled?: boolean; onUploadingChange: (pending: boolean) => void }) {
  const hint = data.layout === "slider" ? null : heroImageHints[data.layout];
  if (!hint) return null;
  const images = heroImages(data);
  const setImages = (next: string[]) => set({ mediaId: next[0] || null, extraMediaIds: next.slice(1) });
  const chosen = images.filter(Boolean).length;
  // Có khối nội dung trượt thì mỗi khối có bộ ảnh riêng (tự chuyển ảnh trong khối), khối 1 dùng các ảnh ở đây.
  const panelMode = (data.panels ?? []).length > 0;
  const shown = images;
  return <Section field="image" hint={`${hint.hint} ${panelMode ? "Mỗi khối trượt có bộ ảnh riêng; từ 2 ảnh thì ảnh trong khối tự chuyển." : "Có từ 2 ảnh thì website tự chuyển ảnh sau vài giây (chữ giữ nguyên), kèm chấm để xem từng ảnh."}`} title={panelMode ? `${hint.label} — khối 1 (${images.length}/${maxHeroImages})` : `${hint.label} (${images.length}/${maxHeroImages})`}>
    {shown.map((mediaId, index) => <ListItem index={index} key={index} length={images.length} noun="Ảnh" onDelete={shown.length > 1 ? () => setImages(images.filter((_, entryIndex) => entryIndex !== index)) : undefined} onMove={shown.length > 1 ? direction => setImages(changePosition(images, index, direction)) : undefined} summary={mediaId ? null : "Chưa chọn ảnh"}>
      <MediaPicker compact disabled={disabled} label={`Ảnh ${index + 1}`} onUploadingChange={onUploadingChange} preview value={mediaId || null} onChange={next => setImages(images.map((entry, entryIndex) => entryIndex === index ? next ?? "" : entry))} />
      {index > 0 && !mediaId ? <p className="admin-help admin-text-warning">Chưa chọn ảnh: ô này sẽ bị bỏ khi lưu.</p> : null}
    </ListItem>)}
    {data.layout === "background" && chosen === 0 ? <p className="admin-help admin-text-warning">Kiểu này cần ảnh nền; chưa có ảnh thì website hiện nền màu.</p> : null}
    {images.length < maxHeroImages ? <button type="button" onClick={() => setImages([...images, ""])}>Thêm ảnh</button> : null}
  </Section>;
}

type HeroPanel = HeroBlock["data"]["panels"][number];
const maxHeroPanels = 7;
function HeroHighlightsFields({ title, items, onChange }: { title: string; items: HeroBlock["data"]["highlights"]; onChange: (items: HeroBlock["data"]["highlights"]) => void }) {
  return <Section hint="Tối đa 4 điểm nổi bật. Mỗi điểm có một dòng chính và dòng phụ tùy chọn." title={title}>
    {items.map((item, index) => <ListItem index={index} key={index} length={items.length} noun="Điểm nổi bật" onDelete={() => onChange(items.filter((_, current) => current !== index))} onMove={direction => onChange(changePosition(items, index, direction))} summary={item.title}>
      <div className="admin-form-grid"><Field field="title" label="Điểm nổi bật" value={item.title} onChange={title => onChange(patchAt(items, index, { title }))} /><NullableField field="note" label="Dòng phụ" value={item.note} onChange={note => onChange(patchAt(items, index, { note }))} /></div>
    </ListItem>)}
    <button disabled={items.length >= 4} type="button" onClick={() => onChange([...items, { title: "Điểm nổi bật mới", note: null }])}>Thêm điểm nổi bật</button>
  </Section>;
}
// Khối nội dung trượt: khối 1 là các ô phía trên; mỗi khối thêm có chữ, nút và ảnh riêng, website trượt lần lượt.
function HeroPanelsFields({ data, set, disabled, onUploadingChange }: { data: HeroBlock["data"]; set: (patch: Partial<HeroBlock["data"]>) => void; disabled?: boolean; onUploadingChange: (pending: boolean) => void }) {
  const panels = data.panels ?? [];
  const setPanel = (index: number, patch: Partial<HeroPanel>) => set({ panels: patchAt(panels, index, patch) });
  const imageLabel = data.layout === "background" ? "Ảnh nền của khối" : "Ảnh của khối";
  return <Section hint="Mục đầu tiên là nội dung chính phía trên. Các mục bổ sung bên dưới luân phiên cả chữ và ảnh (6 giây mỗi mục). Đây là nội dung con của Phần đầu trang; để thêm một phần mới vào trang, dùng Thêm thành phần ở cột bên phải." title={`Các mục trượt bổ sung (${panels.length}/${maxHeroPanels})`}>
    {panels.map((panel, index) => <ListItem index={index} key={index} length={panels.length} noun="Khối" number={index + 2} onDelete={() => set({ panels: panels.filter((_, panelIndex) => panelIndex !== index) })} onMove={direction => set({ panels: changePosition(panels, index, direction) })} summary={panel.title}>
      <div className="admin-form-grid"><NullableField field="eyebrow" label="Dòng giới thiệu" value={panel.eyebrow} onChange={eyebrow => setPanel(index, { eyebrow })} /><Field field="title" label="Tiêu đề" value={panel.title} onChange={title => setPanel(index, { title })} /></div>
      {panel.title.trim() ? null : <p className="admin-help admin-text-warning">Khối chưa có tiêu đề sẽ bị bỏ khi lưu.</p>}
      <BlockImagesField disabled={disabled} ids={[panel.mediaId ?? "", ...(panel.extraMediaIds ?? [])]} label={imageLabel} onChange={ids => setPanel(index, { mediaId: ids[0] || null, extraMediaIds: ids.slice(1) })} onUploadingChange={onUploadingChange} />
      <NullableField field="description" label="Mô tả" multiline value={panel.description} onChange={description => setPanel(index, { description })} />
      <AdminCheckbox checked={panel.highlights === undefined} onChange={event => setPanel(index, { highlights: event.target.checked ? undefined : structuredClone(data.highlights) })}>Dùng điểm nổi bật chung của phần đầu trang</AdminCheckbox>
      <HeroHighlightsFields title={`Điểm nổi bật của mục ${index + 2}`} items={panel.highlights ?? data.highlights} onChange={highlights => setPanel(index, { highlights })} />
      <ActionFields field="primaryAction" title="Nút chính" value={panel.primaryAction} onChange={primaryAction => setPanel(index, { primaryAction })} />
      <ActionFields field="secondaryAction" title="Nút phụ" value={panel.secondaryAction} onChange={secondaryAction => setPanel(index, { secondaryAction })} />
    </ListItem>)}
    {panels.length < maxHeroPanels ? <button type="button" onClick={() => set({ panels: [...panels, { eyebrow: data.eyebrow, title: "Tiêu đề mục trượt mới", description: null, primaryAction: data.primaryAction, secondaryAction: null, mediaId: null, extraMediaIds: [], highlights: [] }] })}>Thêm mục trượt</button> : null}
  </Section>;
}

function HeroFields({ block, onChange, disabled, onUploadingChange, part }: { block: HeroBlock; onChange: (block: PageBlock) => void; disabled?: boolean; onUploadingChange: (pending: boolean) => void; part: "content" | "media" }) {
  const data = block.data;
  const set = (patch: Partial<HeroBlock["data"]>) => onChange({ ...block, data: { ...data, ...patch } });
  const slider = data.layout === "slider";
  const layoutName = `hero-layout-${useId()}`;
  if (part === "media") return <>
    <LayoutPicker label="Kiểu bố cục" name={layoutName} note="Áp dụng chung cho mọi mục trượt. Chữ, ảnh và điểm nổi bật: bấm vào từng mục ở danh sách bên trái." onChange={layout => set({ layout })} options={heroLayoutOptions} value={data.layout} />
    {slider ? <Field field="title" label="Tiêu đề (cho Google; trên website chỉ hiện chữ của từng ảnh)" value={data.title} onChange={title => set({ title })} /> : null}
  </>;
  if (slider) return <>
    <NullableField field="eyebrow" label="Dòng giới thiệu" value={data.eyebrow} onChange={eyebrow => set({ eyebrow })} />
    <Field field="title" label="Tiêu đề (cho Google; trên website chỉ hiện chữ của từng ảnh)" value={data.title} onChange={title => set({ title })} />
    <HeroSlidesFields data={data} disabled={disabled} onUploadingChange={onUploadingChange} set={set} />
  </>;
  return <>
    <Section title="Mục trượt 1">
      <NullableField field="eyebrow" label="Dòng giới thiệu" value={data.eyebrow} onChange={eyebrow => set({ eyebrow })} />
      <Field field="title" label="Tiêu đề" value={data.title} onChange={title => set({ title })} />
      <HeroImagesFields data={data} disabled={disabled} onUploadingChange={onUploadingChange} set={set} />
      <NullableField field="description" label="Mô tả" multiline value={data.description} onChange={description => set({ description })} />
      <HeroHighlightsFields title="Điểm nổi bật của mục 1" items={data.highlights} onChange={highlights => set({ highlights })} />
      <ActionFields field="primaryAction" title="Nút chính" value={data.primaryAction} onChange={primaryAction => set({ primaryAction })} />
      <ActionFields field="secondaryAction" title="Nút phụ" value={data.secondaryAction} onChange={secondaryAction => set({ secondaryAction })} />
      <NullableField field="footnote" label="Dòng ghi chú dưới nút (ví dụ: Dùng thử miễn phí 15 ngày)" value={data.footnote} onChange={footnote => set({ footnote })} />
    </Section>
    <HeroPanelsFields data={data} disabled={disabled} onUploadingChange={onUploadingChange} set={set} />
  </>;
}

// Các ảnh trượt, chữ và nút của từng mục thuộc tab Nội dung.
function HeroSlidesFields({ data, set, disabled, onUploadingChange }: { data: HeroBlock["data"]; set: (patch: Partial<HeroBlock["data"]>) => void; disabled?: boolean; onUploadingChange: (pending: boolean) => void }) {
  const slides = data.slides;
  const setSlide = (index: number, patch: Partial<HeroBlock["data"]["slides"][number]>) => set({ slides: patchAt(slides, index, patch) });
  return <>
    {<Section title={`Các ảnh trượt (${slides.length}/8)`}>
      {slides.length === 0 ? <p className="admin-help admin-text-warning">Chưa có ảnh nào: website sẽ hiện tiêu đề trên nền màu.</p> : null}
      {slides.map((slide, index) => <ListItem index={index} key={index} length={slides.length} noun="Ảnh trượt" onDelete={() => set({ slides: slides.filter((_, slideIndex) => slideIndex !== index) })} onMove={direction => set({ slides: changePosition(slides, index, direction) })} summary={slide.title}>
        <div className="contents" data-field="image"><MediaPicker compact disabled={disabled} hint="Ảnh ngang, rộng từ 1920px. Ảnh banner đã có chữ thì để trống các ô chữ bên dưới." label={`Ảnh trượt ${index + 1}`} onUploadingChange={onUploadingChange} preview value={slide.mediaId || null} onChange={mediaId => setSlide(index, { mediaId: mediaId ?? "" })} /></div>
        {slide.mediaId ? null : <p className="admin-help admin-text-warning">Chưa chọn ảnh: ảnh trượt này sẽ bị bỏ khi lưu.</p>}
        <div className="admin-form-grid"><NullableField field="title" label="Chữ lớn trên ảnh (tùy chọn)" value={slide.title} onChange={title => setSlide(index, { title })} /><NullableField field="description" label="Mô tả ngắn (tùy chọn)" value={slide.description} onChange={description => setSlide(index, { description })} /></div>
        <ActionFields field="action" title="Nút trên ảnh" value={slide.action} onChange={action => setSlide(index, { action })} />
        
      </ListItem>)}
      {slides.length < 8 ? <button type="button" onClick={() => set({ slides: [...slides, { mediaId: "", title: null, description: null, action: null }] })}>Thêm ảnh trượt</button> : null}
    </Section>}
  </>;
}

type MediaTextBlock = Extract<PageBlock, { type: "media_text" }>;
type ColumnsBlock = Extract<PageBlock, { type: "columns" }>;
const columnItemKinds: ReadonlyArray<{ kind: ColumnItem["kind"]; label: string }> = [
  { kind: "heading", label: "Tiêu đề" }, { kind: "text", label: "Đoạn văn" }, { kind: "image", label: "Ảnh" }, { kind: "button", label: "Nút" }, { kind: "list", label: "Danh sách ✓" },
];
const alignOptions = [["left", "Trái"], ["center", "Giữa"], ["right", "Phải"]] as const;

function ColumnItemFields({ item, onChange, disabled, onUploadingChange }: { item: ColumnItem; onChange: (item: ColumnItem) => void; disabled?: boolean; onUploadingChange: (pending: boolean) => void }) {
  const align = (value: "left" | "center" | "right", apply: (next: "left" | "center" | "right") => ColumnItem) => <label className="admin-field">Căn chữ<select disabled={disabled} onChange={event => onChange(apply(event.target.value as "left" | "center" | "right"))} value={value}>{alignOptions.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>;
  switch (item.kind) {
    case "heading": return <>
      <Field label="Chữ tiêu đề" value={item.text} onChange={text => onChange({ ...item, text })} />
      <div className="admin-form-grid">
        <label className="admin-field">Cỡ chữ<select disabled={disabled} onChange={event => onChange({ ...item, level: event.target.value as typeof item.level })} value={item.level}><option value="h2">Lớn</option><option value="h3">Vừa</option><option value="h4">Nhỏ</option></select></label>
        {align(item.align, next => ({ ...item, align: next }))}
      </div>
    </>;
    case "text": return <>
      <Field label="Nội dung" multiline value={item.text} onChange={text => onChange({ ...item, text })} />
      {align(item.align, next => ({ ...item, align: next }))}
    </>;
    case "image": return <>
      <BlockImagesField disabled={disabled} ids={[item.mediaId ?? "", ...(item.extraMediaIds ?? [])]} onChange={ids => onChange({ ...item, mediaId: ids[0] || null, extraMediaIds: ids.slice(1) })} onUploadingChange={onUploadingChange} />
      <NullableField field="alt" label="Mô tả ảnh (cho người khiếm thị và SEO)" value={item.alt} onChange={alt => onChange({ ...item, alt })} />
      <label className="admin-field">Cách hiển thị<select disabled={disabled} onChange={event => onChange({ ...item, fit: event.target.value as typeof item.fit })} value={item.fit}><option value="contain">Vừa khung (giữ nguyên tỉ lệ)</option><option value="cover">Phủ kín khung 4:3</option></select></label>
    </>;
    case "button": return <>
      <div className="admin-form-grid">
        <Field field="label" label="Chữ trên nút" value={item.label} onChange={label => onChange({ ...item, label })} />
        <Field field="href" label="Dẫn tới (/contact hoặc https://…)" value={item.href} onChange={href => onChange({ ...item, href })} />
      </div>
      <label className="admin-field">Kiểu nút<select disabled={disabled} onChange={event => onChange({ ...item, style: event.target.value as typeof item.style })} value={item.style}><option value="primary">Nút chính</option><option value="secondary">Nút phụ</option></select></label>
    </>;
    case "list": return <AdminListEditor addLabel="Thêm dòng" itemLabel="Dòng" items={item.items} maxItems={12} maxLength={200} onChange={items => onChange({ ...item, items })} placeholder="Ví dụ: Báo cáo doanh thu theo thời gian thực" />;
  }
}

const columnsRatioOptions = [["equal", "Hai cột đều nhau (50/50)"], ["left_wide", "Cột trái rộng hơn (60/40)"], ["right_wide", "Cột phải rộng hơn (40/60)"]] as const;

function ColumnsFields({ block, onChange, disabled, onUploadingChange }: { block: ColumnsBlock; onChange: (block: PageBlock) => void; disabled?: boolean; onUploadingChange: (pending: boolean) => void }) {
  const data = block.data;
  const set = (patch: Partial<ColumnsBlock["data"]>) => onChange({ ...block, data: { ...data, ...patch } });
  const setItems = (columnIndex: number, items: ColumnItem[]) => set({ columns: data.columns.map((column, index) => index === columnIndex ? { items } : column) });
  function setCount(count: number) {
    if (count === data.columns.length) return;
    if (count > data.columns.length) { set({ columns: [...data.columns, ...Array.from({ length: count - data.columns.length }, () => ({ items: [] as ColumnItem[] }))] }); return; }
    // Bớt cột: nội dung của cột bị bỏ được dồn vào cột cuối còn lại để không mất dữ liệu (tối đa 12 mục mỗi cột).
    const kept = data.columns.slice(0, count);
    kept[count - 1] = { items: [...kept[count - 1].items, ...data.columns.slice(count).flatMap(column => column.items)].slice(0, 12) };
    set({ columns: kept });
  }
  return <>
    <NullableField field="eyebrow" label="Dòng giới thiệu (tùy chọn)" value={data.eyebrow} onChange={eyebrow => set({ eyebrow })} />
    <NullableField field="title" label="Tiêu đề chung phía trên các cột (tùy chọn)" value={data.title} onChange={title => set({ title })} />
    <Section title="Bố cục các cột">
      <div className="admin-form-grid">
        <label className="admin-field">Số cột<select disabled={disabled} onChange={event => setCount(Number(event.target.value))} value={data.columns.length}><option value={2}>2 cột</option><option value={3}>3 cột</option><option value={4}>4 cột</option></select></label>
        {data.columns.length === 2 ? <label className="admin-field">Tỉ lệ cột<select disabled={disabled} onChange={event => set({ layout: event.target.value as ColumnsBlock["data"]["layout"] })} value={data.layout}>{columnsRatioOptions.map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label> : null}
        <label className="admin-field">Khoảng cách giữa các cột<select disabled={disabled} onChange={event => set({ gap: event.target.value as ColumnsBlock["data"]["gap"] })} value={data.gap}><option value="sm">Gọn</option><option value="md">Vừa</option><option value="lg">Rộng</option></select></label>
        <label className="admin-field">Căn các cột theo chiều dọc<select disabled={disabled} onChange={event => set({ verticalAlign: event.target.value as ColumnsBlock["data"]["verticalAlign"] })} value={data.verticalAlign}><option value="top">Trên</option><option value="center">Giữa</option><option value="bottom">Dưới</option></select></label>
        <label className="admin-field">Trên điện thoại<select disabled={disabled} onChange={event => set({ stack: event.target.value as ColumnsBlock["data"]["stack"] })} value={data.stack}><option value="normal">Xếp dọc theo thứ tự cột</option><option value="reverse">Đưa cột cuối lên trên</option></select></label>
      </div>
    </Section>
    {data.columns.map((column, columnIndex) => <Section key={columnIndex} title={`Cột ${columnIndex + 1} (${column.items.length}/12 mục)`}>
      {column.items.map((item, itemIndex) => <ListItem field={`column:${columnIndex}:${itemIndex}`} index={itemIndex} key={itemIndex} length={column.items.length} noun={columnItemKinds.find(entry => entry.kind === item.kind)?.label ?? "Mục"} onDelete={() => setItems(columnIndex, column.items.filter((_, index) => index !== itemIndex))} onMove={delta => setItems(columnIndex, moveListItem(column.items, itemIndex, delta))}>
        <ColumnItemFields disabled={disabled} item={item} onChange={next => setItems(columnIndex, column.items.map((entry, index) => index === itemIndex ? next : entry))} onUploadingChange={onUploadingChange} />
      </ListItem>)}
      {column.items.length ? null : <p className="admin-help">Cột trống. Thêm tiêu đề, đoạn văn, ảnh, nút hoặc danh sách bên dưới.</p>}
      {column.items.length < 12 ? <div aria-label={`Thêm vào cột ${columnIndex + 1}`} className="admin-chips" role="group">{columnItemKinds.map(entry => <button className="admin-chip" disabled={disabled} key={entry.kind} onClick={() => setItems(columnIndex, [...column.items, newColumnItem(entry.kind)])} type="button">+ {entry.label}</button>)}</div> : null}
    </Section>)}
  </>;
}

const mediaTextLayoutOptions: ReadonlyArray<LayoutOption<MediaTextBlock["data"]["layout"]>> = [
  { value: "image_right", label: "Chữ trái · ảnh phải", hint: "Phần chữ nằm bên trái, ảnh nằm bên phải.", preview: heroLayoutPreviews.split },
  { value: "image_left", label: "Ảnh trái · chữ phải", hint: "Ảnh nằm bên trái, phần chữ nằm bên phải.", preview: heroLayoutPreviews.split_reverse },
  { value: "auto", label: "Tự động xen kẽ", hint: "Các khối “Ảnh + chữ” nằm liền nhau tự đổi bên lần lượt (khối đầu của dãy: ảnh trái, rồi phải, trái…). Thêm hoặc xóa khối ở giữa là dãy tự xen kẽ lại, không phải chọn từng bên.", preview: heroLayoutPreviews.split_reverse },
];

// Nhiều ảnh cho khối ảnh + chữ và khối ảnh: ô đầu là `mediaId`, các ô sau là `extraMediaIds`. Ô chưa chọn ảnh vẫn giữ trong form, bỏ khi lưu.
const maxBlockImages = 8;
function BlockImagesField({ ids, onChange, disabled, onUploadingChange, hint, label = "Ảnh" }: { ids: string[]; onChange: (ids: string[]) => void; disabled?: boolean; onUploadingChange: (pending: boolean) => void; hint?: string; label?: string }) {
  const list = ids.length ? ids : [""];
  return <Section field="image" hint={`${hint ? `${hint} ` : ""}Có từ 2 ảnh thì website tự chuyển ảnh sau vài giây, kèm chấm để xem từng ảnh.`} title={`${label} (${list.length}/${maxBlockImages})`}>
    {list.map((mediaId, index) => <ListItem index={index} key={index} length={list.length} noun="Ảnh" onDelete={list.length > 1 ? () => onChange(list.filter((_, entryIndex) => entryIndex !== index)) : undefined} onMove={list.length > 1 ? direction => onChange(changePosition(list, index, direction)) : undefined} summary={mediaId ? null : "Chưa chọn ảnh"}>
      <MediaPicker compact disabled={disabled} label={`Ảnh ${index + 1}`} onUploadingChange={onUploadingChange} preview value={mediaId || null} onChange={next => onChange(list.map((entry, entryIndex) => entryIndex === index ? next ?? "" : entry))} />
      {index > 0 && !mediaId ? <p className="admin-help admin-text-warning">Chưa chọn ảnh: ô này sẽ bị bỏ khi lưu.</p> : null}
    </ListItem>)}
    {list.length < maxBlockImages ? <button disabled={disabled} type="button" onClick={() => onChange([...list, ""])}>Thêm ảnh</button> : null}
  </Section>;
}

function MediaTextFields({ block, onChange, disabled, onUploadingChange }: { block: MediaTextBlock; onChange: (block: PageBlock) => void; disabled?: boolean; onUploadingChange: (pending: boolean) => void }) {
  const data = block.data;
  const set = (patch: Partial<MediaTextBlock["data"]>) => onChange({ ...block, data: { ...data, ...patch } });
  return <>

    <IntroFields description={data.description} eyebrow={data.eyebrow} onPatch={set} title={data.title} />
    <Section field="bullets" title="Danh sách có dấu ✓ (tùy chọn)"><AdminListEditor addLabel="Thêm dòng" itemLabel="Dòng" items={data.bullets} maxItems={8} maxLength={200} onChange={bullets => set({ bullets })} placeholder="Ví dụ: Báo cáo doanh thu theo thời gian thực" /></Section>
    <BlockImagesField disabled={disabled} hint="Ảnh chụp màn hình phần mềm, ảnh sản phẩm hoặc minh họa. Nên rộng từ 1200px." ids={[data.mediaId ?? "", ...(data.extraMediaIds ?? [])]} onChange={ids => set({ mediaId: ids[0] || null, extraMediaIds: ids.slice(1) })} onUploadingChange={onUploadingChange} />
    <ActionFields field="primaryAction" title="Nút chính" value={data.primaryAction} onChange={primaryAction => set({ primaryAction })} />
    <ActionFields field="secondaryAction" title="Nút phụ" value={data.secondaryAction} onChange={secondaryAction => set({ secondaryAction })} />
  </>;
}

type PricingBlock = Extract<PageBlock, { type: "pricing" }>;
type PricingPlan = PricingBlock["data"]["plans"][number];
// Cùng form bảng giá dùng cho trang chi tiết sản phẩm/dịch vụ (dữ liệu chung `pricingDataSchema`).
export function PricingEditor({ value, onChange }: { value: PricingBlock["data"]; onChange: (value: PricingBlock["data"]) => void }) {
  return <PricingFields block={{ type: "pricing", isEnabled: true, data: value }} onChange={(block) => { if (block.type === "pricing") onChange(block.data); }} />;
}

function PricingFields({ block, onChange }: { block: PricingBlock; onChange: (block: PageBlock) => void }) {
  const data = block.data;
  const set = (patch: Partial<PricingBlock["data"]>) => onChange({ ...block, data: { ...data, ...patch } });
  const setPlan = (index: number, patch: Partial<PricingPlan>) => set({ plans: patchAt(data.plans, index, patch) });
  return <>
    <IntroFields description={data.description} eyebrow={data.eyebrow} onPatch={set} title={data.title} />
    <NullableField field="note" label="Ghi chú dưới bảng giá (ví dụ: Giá chưa gồm VAT)" value={data.note} onChange={note => set({ note })} />
    <Section title={`Các gói (${data.plans.length}/4)`}>{data.plans.map((plan, index) => <ListItem index={index} key={index} length={data.plans.length} noun="Gói" onDelete={() => { if (data.plans.length > 1) set({ plans: data.plans.filter((_, planIndex) => planIndex !== index) }); }} onMove={direction => set({ plans: changePosition(data.plans, index, direction) })} summary={plan.name}>
      <div className="admin-form-grid"><Field field="name" label="Tên gói" value={plan.name} onChange={name => setPlan(index, { name })} /><NullableField field="badge" label="Nhãn nổi bật (ví dụ: Phổ biến)" value={plan.badge} onChange={badge => setPlan(index, { badge })} /></div>
      <div className="admin-form-grid"><Field field="price" label="Giá (ví dụ: 199.000đ hoặc Liên hệ)" value={plan.price} onChange={price => setPlan(index, { price })} /><NullableField field="period" label="Đơn vị (ví dụ: /tháng)" value={plan.period} onChange={period => setPlan(index, { period })} /></div>
      <NullableField field="description" label="Mô tả ngắn" value={plan.description} onChange={description => setPlan(index, { description })} />
      <Section title={`Tính năng của gói ${index + 1}`}><AdminListEditor addLabel="Thêm tính năng" itemLabel={`Tính năng gói ${index + 1}`} items={plan.features} maxItems={20} maxLength={200} onChange={features => setPlan(index, { features })} placeholder="Ví dụ: Không giới hạn đơn hàng" /></Section>
      <ActionFields field="action" title="Nút của gói" value={plan.action} onChange={action => setPlan(index, { action })} />
      <CardColor onChange={background => setPlan(index, { background })} value={plan.background} />
      <AdminCheckbox checked={plan.highlighted} onChange={event => set({ plans: data.plans.map((entry, planIndex) => ({ ...entry, highlighted: planIndex === index ? event.target.checked : false })) })}>Gói nổi bật (làm to, viền màu)</AdminCheckbox>
      
    </ListItem>)}{data.plans.length < 4 ? <button type="button" onClick={() => set({ plans: [...data.plans, { name: `Gói ${data.plans.length + 1}`, price: "Liên hệ", period: null, description: null, features: [], action: { label: "Đăng ký", href: "/contact" }, highlighted: false, badge: null }] })}>Thêm gói</button> : null}</Section>
  </>;
}

type GroupedListBlock = Extract<PageBlock, { type: "grouped_list" }>;
type GroupedListGroup = GroupedListBlock["data"]["groups"][number];
const maxGroupedListGroups = 6;
const maxGroupedListItems = 30;

function GroupedListFields({ block, onChange }: { block: GroupedListBlock; onChange: (block: PageBlock) => void }) {
  const data = block.data;
  const set = (patch: Partial<GroupedListBlock["data"]>) => onChange({ ...block, data: { ...data, ...patch } });
  const setGroup = (index: number, patch: Partial<GroupedListGroup>) => set({ groups: patchAt(data.groups, index, patch) });
  return <>
    <IntroFields description={data.description} eyebrow={data.eyebrow} onPatch={set} title={data.title} />
    <div className="admin-form-grid">
      <NullableField field="groupLabel" label="Nhãn nhỏ trên tên nhóm (ví dụ: Nhóm ngành)" value={data.groupLabel} onChange={groupLabel => set({ groupLabel })} />
      <AdminCheckbox className="self-end" checked={data.showCount} onChange={event => set({ showCount: event.target.checked })}>Hiện số mục ở góc mỗi nhóm</AdminCheckbox>
    </div>
    <Section hint="Mỗi nhóm là một thẻ, biểu tượng cùng tông xanh thương hiệu; tiêu đề phần căn trái. 2 nhóm trải hết bề ngang, từ 3 nhóm xếp 3 cột. Mục có đường dẫn thì bấm được (ví dụ /equipment/may-pos-iorder-iod86)." title={`Các nhóm (${data.groups.length}/${maxGroupedListGroups})`}>
      {data.groups.map((group, index) => <ListItem index={index} key={index} length={data.groups.length} noun="Nhóm" onDelete={() => { if (data.groups.length > 1) set({ groups: data.groups.filter((_, groupIndex) => groupIndex !== index) }); }} onMove={direction => set({ groups: changePosition(data.groups, index, direction) })} summary={group.title}>
        <div className="flex items-end gap-2"><div className="admin-field shrink-0">Biểu tượng<IconPicker label={`Biểu tượng nhóm ${index + 1}`} onChange={icon => setGroup(index, { icon })} value={group.icon} /></div><div className="min-w-0 flex-1"><Field label={`Tên nhóm ${index + 1}`} value={group.title} onChange={title => setGroup(index, { title })} /></div></div>
        {group.title.trim() ? null : <p className="admin-help admin-text-warning">Nhóm cần có tên để lưu được.</p>}
        <div className="admin-field"><span>Các mục ({group.items.length}/{maxGroupedListItems})</span>
          {group.items.map((item, itemIndex) => {
            const setItems = (items: GroupedListGroup["items"]) => setGroup(index, { items });
            const label = `mục ${itemIndex + 1} của nhóm ${index + 1}`;
            return <div className="admin-grouped-row" key={itemIndex} data-builder-item={itemIndex}>
              <IconPicker label={`Biểu tượng ${label}`} onChange={icon => setItems(patchAt(group.items, itemIndex, { icon }))} value={item.icon} />
              <input aria-label={`Tên ${label}`} className="admin-input" maxLength={120} onChange={event => setItems(patchAt(group.items, itemIndex, { label: event.target.value }))} placeholder="Ví dụ: Thời trang" value={item.label} />
              <input aria-label={`Đường dẫn ${label}`} className="admin-input admin-grouped-row__href" maxLength={1000} onChange={event => setItems(patchAt(group.items, itemIndex, { href: event.target.value || null }))} placeholder="Đường dẫn (tùy chọn)" value={item.href ?? ""} />
              <AdminListRowControls index={itemIndex} label={label} length={group.items.length} onMove={direction => setItems(moveListItem(group.items, itemIndex, direction))} onRemove={() => setItems(group.items.filter((_, entryIndex) => entryIndex !== itemIndex))} />
            </div>;
          })}
          {group.items.some(item => !item.label.trim()) ? <p className="admin-help admin-text-warning">Mục để trống tên sẽ bị bỏ khi lưu.</p> : null}
          {group.items.length < maxGroupedListItems ? <button className="justify-self-start" type="button" onClick={() => setGroup(index, { items: [...group.items, { label: "", icon: group.items.at(-1)?.icon ?? null, href: null }] })}>Thêm mục</button> : null}
        </div>
        <ActionFields field="action" title="Nút cuối thẻ" value={group.action} onChange={action => setGroup(index, { action })} />
        <CardColor onChange={background => setGroup(index, { background })} value={group.background} />
        
      </ListItem>)}
      {data.groups.length < maxGroupedListGroups ? <button type="button" onClick={() => set({ groups: [...data.groups, { title: `Nhóm ${data.groups.length + 1}`, icon: null, items: [], action: data.groups.at(-1)?.action ?? null }] })}>Thêm nhóm</button> : null}
    </Section>
  </>;
}

// Mục chưa có tên giữ trong form để nhập tiếp, nhưng bỏ khi lưu (schema bắt buộc tên).
export function withoutEmptyGroupedListItems(blocks: PageBlock[]): PageBlock[] {
  return blocks.map(block => block.type === "grouped_list" ? { ...block, data: { ...block.data, groups: block.data.groups.map(group => ({ ...group, items: group.items.filter(item => item.label.trim()) })) } } : block);
}

type VideoBlock = Extract<PageBlock, { type: "video" }>;

// Khối video: dán link YouTube, xem trước ngay trong CMS bằng khung phát thật.
function VideoFields({ block, onChange }: { block: VideoBlock; onChange: (block: PageBlock) => void }) {
  const set = (patch: Partial<VideoBlock["data"]>) => onChange({ ...block, data: { ...block.data, ...patch } });
  const videoId = youtubeVideoId(block.data.url);
  return <>
    <AdminHintedField hint="Dán link để xem trước video ngay tại đây. Nhận link xem (watch), link rút gọn youtu.be, Shorts và video trực tiếp. Video nhúng ở chế độ bảo mật nâng cao của YouTube (không đặt cookie cho tới khi người xem bấm phát). Thu nhỏ video bằng “Độ rộng nội dung” trong mục Giao diện khối." label="Link video YouTube"><label className="admin-field" data-field="url">Link video YouTube<input inputMode="url" onChange={event => set({ url: event.target.value })} placeholder="https://www.youtube.com/watch?v=… hoặc https://youtu.be/…" value={block.data.url} /></label></AdminHintedField>
    {block.data.url.trim() && !videoId ? <p className="admin-help admin-text-warning">Link chưa đúng dạng YouTube. Mở video trên YouTube, bấm Chia sẻ rồi sao chép link.</p> : null}
    {videoId ? <div className="admin-video-preview"><iframe allow="encrypted-media; picture-in-picture; fullscreen" loading="lazy" referrerPolicy="strict-origin-when-cross-origin" src={youtubeEmbedUrl(videoId)} title="Xem trước video" /></div> : null}
    <NullableField field="eyebrow" label="Dòng giới thiệu" value={block.data.eyebrow} onChange={eyebrow => set({ eyebrow })} />
    <NullableField field="title" label="Tiêu đề (tùy chọn)" value={block.data.title} onChange={title => set({ title })} />
    <NullableField field="description" label="Mô tả" multiline value={block.data.description} onChange={description => set({ description })} />
    <NullableField field="caption" label="Chú thích dưới video" value={block.data.caption} onChange={caption => set({ caption })} />
  </>;
}

function StatsFields({ block, onChange }: { block: Extract<PageBlock, { type: "stats" }>; onChange: (block: PageBlock) => void }) {
  return <><NullableField field="eyebrow" label="Dòng giới thiệu" value={block.data.eyebrow} onChange={eyebrow => onChange({ ...block, data: { ...block.data, eyebrow } })} /><NullableField field="title" label="Tiêu đề" value={block.data.title} onChange={title => onChange({ ...block, data: { ...block.data, title } })} /><Section title="Các số liệu">{block.data.items.map((item, index) => <ListItem index={index} key={index} length={block.data.items.length} noun="Số liệu" onDelete={() => onChange({ ...block, data: { ...block.data, items: block.data.items.filter((_, itemIndex) => itemIndex !== index) } })} onMove={direction => onChange({ ...block, data: { ...block.data, items: changePosition(block.data.items, index, direction) } })} summary={`${item.value} ${item.label}`}><div className="admin-form-grid"><Field field="value" label="Giá trị" value={item.value} onChange={value => onChange({ ...block, data: { ...block.data, items: patchAt(block.data.items, index, { value }) } })} /><Field field="label" label="Nhãn" value={item.label} onChange={label => onChange({ ...block, data: { ...block.data, items: patchAt(block.data.items, index, { label }) } })} /></div><NullableField field="note" label="Ghi chú" value={item.note} onChange={note => onChange({ ...block, data: { ...block.data, items: patchAt(block.data.items, index, { note }) } })} /></ListItem>)}<button type="button" onClick={() => onChange({ ...block, data: { ...block.data, items: [...block.data.items, { value: "0", label: "Nhãn số liệu", note: null }] } })}>Thêm số liệu</button></Section></>;
}

function CardBlockFields({ block, onChange, disabled, onUploadingChange }: { block: CardBlock; onChange: (block: PageBlock) => void; disabled?: boolean; onUploadingChange: (pending: boolean) => void }) {
  return <><IntroFields description={block.data.description} eyebrow={block.data.eyebrow} onPatch={patch => onChange({ ...block, data: { ...block.data, ...patch } })} title={block.data.title} />{block.type === "industries" || block.type === "ecosystem" ? <div className="flex flex-wrap items-center gap-3"><p className="admin-help m-0">Thành phần cũ, hiển thị giống “Lưới thẻ”.</p><button type="button" onClick={() => onChange({ ...block, type: "features" })}>Chuyển thành Lưới thẻ</button></div> : null}{block.type === "process" ? <AdminHintedField hint="Kiểu trượt tự chuyển bước sau vài giây, khách bấm bước nào thì xem nội dung bước đó; mỗi bước có thể kèm ảnh minh họa." label="Kiểu hiển thị"><label className="admin-field" data-field="cardStyle">Kiểu hiển thị<select disabled={disabled} onChange={event => onChange({ ...block, data: { ...block.data, cardStyle: event.target.value === "stepper" ? "stepper" : undefined } })} value={block.data.cardStyle === "stepper" ? "stepper" : "row"}><option value="row">Các bước nối nhau (hàng ngang)</option><option value="stepper">Trượt từng bước (danh sách bên trái, nội dung trượt bên phải)</option></select></label></AdminHintedField> : null}<CardItemsEditor bento={block.type !== "process" && block.data.cardStyle === "bento"} items={block.data.items} onChange={items => onChange({ ...block, data: { ...block.data, items } })} showIcons={block.type !== "process" && block.data.cardStyle !== "gallery" && block.data.cardStyle !== "slider" && block.data.cardStyle !== "document" && block.data.cardStyle !== "document_slider"} showImages={block.type !== "process" || block.data.cardStyle === "stepper"} imageHint={block.data.cardStyle === "document" || block.data.cardStyle === "document_slider" ? "Bản chụp giấy tờ (ảnh đứng, rộng từ 1200px, đọc rõ chữ). Chỉ ảnh đầu tiên của thẻ được dùng; khách bấm thẻ để xem ảnh lớn." : block.data.cardStyle === "gallery" ? "Ảnh cửa hàng thực tế (ảnh ngang, tỉ lệ 4:3, rộng từ 800px). Thêm nhiều ảnh thì ảnh tự đổi." : block.data.cardStyle === "slider" ? "Ảnh cửa hàng thực tế (ảnh ngang, tỉ lệ 16:10, rộng từ 1200px). Chỉ ảnh đầu tiên của thẻ được dùng; tên và mô tả hiện khi rê chuột." : block.data.cardStyle === "mosaic" ? "Ảnh JPG ngang (tỉ lệ khoảng 16:10, rộng từ 1200px) phủ kín ô; ảnh PNG/WebP nền trong suốt thì đặt to ở góc ô trên nền xanh đặc. Thêm nhiều ảnh thì ảnh tự đổi." : undefined} disabled={disabled} onUploadingChange={onUploadingChange} /></>;
}

function TestimonialsFields({ block, onChange }: { block: Extract<PageBlock, { type: "testimonials" }>; onChange: (block: PageBlock) => void }) {
  return <><IntroFields eyebrow={block.data.eyebrow} onPatch={patch => onChange({ ...block, data: { ...block.data, ...patch } })} title={block.data.title} /><NumberField field="limit" label="Số lượng hiển thị" value={block.data.limit} max={30} onChange={limit => onChange({ ...block, data: { ...block.data, limit } })} /></>;
}

function PartnersFields({ block, onChange }: { block: Extract<PageBlock, { type: "partners" }>; onChange: (block: PageBlock) => void }) {
  return <><IntroFields description={block.data.description ?? null} eyebrow={block.data.eyebrow} onPatch={patch => onChange({ ...block, data: { ...block.data, ...patch } })} title={block.data.title} /><AdminHintedField hint="Logo, tên và liên kết lấy từ mục Đối tác &amp; Đánh giá. Chỉ các mục đang hiển thị mới xuất hiện trên trang chủ." label="Nhóm hiển thị"><label className="admin-field" data-field="kind">Nhóm hiển thị<select value={block.data.kind} onChange={event => onChange({ ...block, data: { ...block.data, kind: event.target.value as typeof block.data.kind } })}><option value="all">Tất cả</option><option value="partner">Đối tác</option><option value="customer">Khách hàng</option></select></label></AdminHintedField><NumberField field="limit" label="Số lượng hiển thị" value={block.data.limit} max={60} onChange={limit => onChange({ ...block, data: { ...block.data, limit } })} /></>;
}

function FeaturedPostsFields({ block, onChange }: { block: Extract<PageBlock, { type: "featured_posts" }>; onChange: (block: PageBlock) => void }) {
  return <><IntroFields eyebrow={block.data.eyebrow} onPatch={patch => onChange({ ...block, data: { ...block.data, ...patch } })} title={block.data.title} /><NumberField field="limit" label="Số bài viết hiển thị" value={block.data.limit} max={12} onChange={limit => onChange({ ...block, data: { ...block.data, limit } })} /></>;
}

function FaqFields({ block, onChange }: { block: Extract<PageBlock, { type: "faq" }>; onChange: (block: PageBlock) => void }) {
  return <><IntroFields eyebrow={block.data.eyebrow} onPatch={patch => onChange({ ...block, data: { ...block.data, ...patch } })} title={block.data.title} /><Section title="Câu hỏi và trả lời">{block.data.items.map((item, index) => <ListItem index={index} key={index} length={block.data.items.length} noun="Câu hỏi" onDelete={() => onChange({ ...block, data: { ...block.data, items: block.data.items.filter((_, itemIndex) => itemIndex !== index) } })} onMove={direction => onChange({ ...block, data: { ...block.data, items: changePosition(block.data.items, index, direction) } })} summary={item.question}><Field field="question" label="Câu hỏi" value={item.question} onChange={question => onChange({ ...block, data: { ...block.data, items: patchAt(block.data.items, index, { question }) } })} /><Field field="answer" label="Trả lời" multiline value={item.answer} onChange={answer => onChange({ ...block, data: { ...block.data, items: patchAt(block.data.items, index, { answer }) } })} /></ListItem>)}<button type="button" onClick={() => onChange({ ...block, data: { ...block.data, items: [...block.data.items, { question: "Câu hỏi mới", answer: "Nội dung trả lời" }] } })}>Thêm câu hỏi</button></Section></>;
}

function CtaFields({ block, onChange }: { block: Extract<PageBlock, { type: "cta" }>; onChange: (block: PageBlock) => void }) {
  return <><IntroFields eyebrow={block.data.eyebrow} onPatch={patch => onChange({ ...block, data: { ...block.data, ...patch } })} title={block.data.title} /><ActionFields title="Nút hành động" value={block.data.action} optional={false} onChange={action => action && onChange({ ...block, data: { ...block.data, action } })} /></>;
}

function LeadFormFields({ block, onChange }: { block: Extract<PageBlock, { type: "lead_form" }>; onChange: (block: PageBlock) => void }) {
  return <><Field label="Tiêu đề" value={block.data.title} onChange={title => onChange({ ...block, data: { ...block.data, title } })} /><NullableField label="Mô tả" multiline value={block.data.description} onChange={description => onChange({ ...block, data: { ...block.data, description } })} /><AdminHintedField hint="Biểu mẫu chỉ bắt buộc họ tên và số điện thoại (kèm email, nhu cầu, mô tả). Hotline, email và giờ làm việc bên cạnh lấy từ Cài đặt › Thông tin website." label="Nhãn nút gửi"><Field label="Nhãn nút gửi" value={block.data.submitLabel} onChange={submitLabel => onChange({ ...block, data: { ...block.data, submitLabel } })} /></AdminHintedField><Section hint="Nút dẫn tới địa chỉ dùng thử trong Cài đặt › Liên kết ngoài; chưa nhập địa chỉ thì thẻ không hiện. Để trống ô thì dùng chữ mặc định." title="Thẻ Đăng ký dùng thử cạnh biểu mẫu"><div className="admin-form-grid"><NullableField label="Câu mời (mặc định: Muốn tự trải nghiệm trước?)" value={block.data.trialTitle ?? null} onChange={trialTitle => onChange({ ...block, data: { ...block.data, trialTitle } })} /><NullableField label="Nhãn nút (mặc định: Đăng ký dùng thử)" value={block.data.trialLabel ?? null} onChange={trialLabel => onChange({ ...block, data: { ...block.data, trialLabel } })} /></div></Section><Section hint="Hiện thành danh sách chọn “Nhu cầu chính”; để trống thì là ô nhập tự do." title="Nhu cầu để khách hàng chọn"><AdminListEditor addLabel="Thêm nhu cầu" itemLabel="Nhu cầu" items={block.data.needOptions} maxItems={20} maxLength={200} onChange={needOptions => onChange({ ...block, data: { ...block.data, needOptions } })} placeholder="Ví dụ: Phần mềm quản lý bán hàng" /></Section></>;
}

function RichTextFields({ block, onChange, disabled }: { block: Extract<PageBlock, { type: "rich_text" }>; onChange: (block: PageBlock) => void; disabled?: boolean }) {
  return <><NullableField field="title" label="Tiêu đề (tùy chọn)" value={block.data.heading} onChange={heading => onChange({ ...block, data: { ...block.data, heading } })} /><div className="admin-field" data-field="body">Nội dung<RichTextEditor disabled={disabled} onChange={body => onChange({ ...block, data: { ...block.data, body } })} showTemplates={false} value={typeof block.data.body === "string" ? plainTextToRichDocument(block.data.body) : block.data.body} /></div></>;
}

function ImageFields({ block, onChange, disabled, onUploadingChange }: { block: Extract<PageBlock, { type: "image" }>; onChange: (block: PageBlock) => void; disabled?: boolean; onUploadingChange: (pending: boolean) => void }) {
  return <><BlockImagesField disabled={disabled} ids={[block.data.mediaId, ...(block.data.extraMediaIds ?? [])]} onChange={ids => onChange({ ...block, data: { ...block.data, mediaId: ids[0] ?? "", extraMediaIds: ids.slice(1) } })} onUploadingChange={onUploadingChange} /><NullableField field="alt" label="Mô tả thay thế" value={block.data.alt} onChange={alt => onChange({ ...block, data: { ...block.data, alt } })} /><NullableField field="caption" label="Chú thích" multiline value={block.data.caption} onChange={caption => onChange({ ...block, data: { ...block.data, caption } })} /></>;
}

function CollectionListFields({ block, onChange }: { block: Extract<PageBlock, { type: "collection_list" }>; onChange: (block: PageBlock) => void }) {
  return <>
    <label className="admin-field" data-field="source">Nguồn nội dung<select value={block.data.source} onChange={event => onChange({ ...block, data: { ...block.data, source: event.target.value as CollectionSource } })}>{collectionSources.map(source => <option key={source.value} value={source.value}>{source.label}</option>)}</select></label>
    {block.data.source === "posts" ? <AdminHintedField hint="Chỉ hiện một loại bài, ví dụ riêng Khuyến mãi hoặc Câu chuyện khách hàng cho một phần trên trang chủ. Bài hướng dẫn có nguồn riêng. Kiểu hiển thị (lưới, nổi bật…) chọn ở tab “Giao diện”." label="Loại bài"><label className="admin-field" data-field="postType">Loại bài<select value={block.data.postType ?? "all"} onChange={event => onChange({ ...block, data: { ...block.data, postType: event.target.value as CollectionPostType } })}>{collectionPostTypes.map(type => <option key={type.value} value={type.value}>{type.label}</option>)}</select></label></AdminHintedField> : null}
    <NullableField field="eyebrow" label="Dòng giới thiệu" value={block.data.eyebrow} onChange={eyebrow => onChange({ ...block, data: { ...block.data, eyebrow } })} />
    <NullableField field="title" label="Tiêu đề (để trống khi danh sách nằm ngay dưới phần đầu trang)" value={block.data.title} onChange={title => onChange({ ...block, data: { ...block.data, title } })} />
    <NullableField field="description" label="Mô tả" multiline value={block.data.description} onChange={description => onChange({ ...block, data: { ...block.data, description } })} />
    <AdminHintedField hint={block.data.limit ? "Có giới hạn số mục: tiêu đề căn trái, bên phải có nút “Xem tất cả →” sang trang tổng hợp của nguồn này." : "Hiển thị tất cả: tiêu đề căn giữa, không có nút “Xem tất cả” (dùng cho trang danh sách)."} label="Số mục tối đa"><Field field="limit" label="Số mục tối đa (để trống: hiển thị tất cả)" min={1} type="number" value={block.data.limit === null ? "" : String(block.data.limit)} onChange={next => onChange({ ...block, data: { ...block.data, limit: next === "" ? null : Math.max(1, Math.min(100, Number(next) || 1)) } })} /></AdminHintedField>
  </>;
}

function BankAccountsFields({ block, onChange }: { block: Extract<PageBlock, { type: "bank_accounts" }>; onChange: (block: PageBlock) => void }) {
  return <><IntroFields description={block.data.description} eyebrow={block.data.eyebrow} onPatch={patch => onChange({ ...block, data: { ...block.data, ...patch } })} title={block.data.title} /><p className="admin-help">Số tài khoản lấy từ Cài đặt › Thông tin doanh nghiệp. Chưa nhập tài khoản nào thì khối không hiện trên website.</p></>;
}

function DownloadListFields({ block, onChange }: { block: Extract<PageBlock, { type: "download_list" }>; onChange: (block: PageBlock) => void }) {
  return <><IntroFields eyebrow={block.data.eyebrow} onPatch={patch => onChange({ ...block, data: { ...block.data, ...patch } })} title={block.data.title} /></>;
}

type BlockFieldsProps<K extends BlockType = BlockType> = { block: PageBlock & { type: K }; onChange: (block: PageBlock) => void; disabled?: boolean; onUploadingChange: (pending: boolean) => void };
type CardFieldsType = CardBlock["type"];

const cardFields = ({ block, onChange, disabled, onUploadingChange }: BlockFieldsProps<CardFieldsType>) => <CardBlockFields block={block} onChange={onChange} disabled={disabled} onUploadingChange={onUploadingChange} />;

// Ô nhập nội dung theo loại thành phần.
const blockFieldRenderers: { [K in BlockType]?: (props: BlockFieldsProps<K>) => ReactNode } = {
  hero: ({ block, disabled, onChange, onUploadingChange }) => <HeroFields block={block} disabled={disabled} onChange={onChange} onUploadingChange={onUploadingChange} part="content" />,
  media_text: ({ block, disabled, onChange, onUploadingChange }) => <MediaTextFields block={block} disabled={disabled} onChange={onChange} onUploadingChange={onUploadingChange} />,
  pricing: ({ block, onChange }) => <PricingFields block={block} onChange={onChange} />,
  grouped_list: ({ block, onChange }) => <GroupedListFields block={block} onChange={onChange} />,
  columns: ({ block, disabled, onChange, onUploadingChange }) => <ColumnsFields block={block} disabled={disabled} onChange={onChange} onUploadingChange={onUploadingChange} />,
  stats: ({ block, onChange }) => <StatsFields block={block} onChange={onChange} />,
  features: cardFields,
  industries: cardFields,
  ecosystem: cardFields,
  process: cardFields,
  testimonials: ({ block, onChange }) => <TestimonialsFields block={block} onChange={onChange} />,
  partners: ({ block, onChange }) => <PartnersFields block={block} onChange={onChange} />,
  featured_posts: ({ block, onChange }) => <FeaturedPostsFields block={block} onChange={onChange} />,
  faq: ({ block, onChange }) => <FaqFields block={block} onChange={onChange} />,
  cta: ({ block, onChange }) => <CtaFields block={block} onChange={onChange} />,
  lead_form: ({ block, onChange }) => <LeadFormFields block={block} onChange={onChange} />,
  rich_text: ({ block, onChange, disabled }) => <RichTextFields block={block} onChange={onChange} disabled={disabled} />,
  image: ({ block, onChange, disabled, onUploadingChange }) => <ImageFields block={block} onChange={onChange} disabled={disabled} onUploadingChange={onUploadingChange} />,
  collection_list: ({ block, onChange }) => <CollectionListFields block={block} onChange={onChange} />,
  video: ({ block, onChange }) => <VideoFields block={block} onChange={onChange} />,
  download_list: ({ block, onChange }) => <DownloadListFields block={block} onChange={onChange} />,
  bank_accounts: ({ block, onChange }) => <BankAccountsFields block={block} onChange={onChange} />,
};

function BlockFields(props: BlockFieldsProps) {
  const render = blockFieldRenderers[props.block.type] as ((props: BlockFieldsProps) => ReactNode) | undefined;
  return render?.(props);
}

export type PageBlocksEditorProps = {
  blocks: PageBlock[];
  onChange: (blocks: PageBlock[]) => void;
  disabled?: boolean;
  readOnly?: boolean;
  onUploadingChange?: (pending: boolean) => void;
  /** Trang danh sách: phần đầu trang cố định ở vị trí đầu, chỉ thêm được khối phục vụ danh sách. */
  listing?: boolean;
  /** Trang tự tạo: hiện các nhóm thành phần ngay trong form để bắt đầu bố cục nhanh hơn. */
  showGroupPicker?: boolean;
  /** Giới hạn loại thành phần theo nơi dùng, ví dụ trang chi tiết không thêm phần đầu trang thứ hai. */
  allowedTypes?: readonly BlockType[];
  layout?: "accordion" | "split" | "builder";
  preview?: ReactNode;
  /**
   * Các phần nằm ngoài danh sách khối (ví dụ trang sản phẩm: phần đầu trang; trang thiết bị: phần đầu trang và thông số) nhưng vẫn là
   * những mục đầu tiên của trình dựng: cố định đầu danh sách, mục thứ i được chọn bằng chỉ số -(i + 1) (cả trên canvas), bảng thuộc tính hiện `detail`.
   */
  leads?: ReadonlyArray<FixedSection>;
  /** Như `leads` nhưng cố định cuối danh sách (ví dụ "Nội dung liên quan"); mục thứ i có chỉ số -(11 + i). */
  tails?: ReadonlyArray<FixedSection>;
  /** Lần bấm trên canvas theo mã: chọn đúng mục con (item) và đưa con trỏ vào đúng trường (field) trong bảng thuộc tính. */
  selectionRequest?: { index: number; item?: string; field?: string; seq: number } | null;
  /** Thành phần đang mở do màn cha giữ (để thẻ "Bố cục trang" mở/nhảy tới); bỏ trống thì tự giữ. */
  openIndex?: number | null;
  onOpenIndexChange?: (index: number | null) => void;
};

const collectionLayoutOptions: ReadonlyArray<LayoutOption<CollectionListLayout>> = [
  { value: "grid", label: "Lưới thẻ", hint: "Ba cột thẻ: ảnh, nhãn chuyên mục, tiêu đề, tóm tắt. Hợp khi có nhiều bài ngang hàng nhau (trang Tin tức).", preview: collectionLayoutPreviews.grid },
  { value: "featured", label: "Nổi bật + danh sách", hint: "Bài đầu tiên to bên trái (ảnh lớn, tóm tắt, “Đọc tiếp”), các bài sau là danh sách gọn bên phải. Đặt số mục tối đa 4–5 cho trang chủ; bài mới nhất sẽ là bài nổi bật.", preview: collectionLayoutPreviews.featured },
  { value: "list", label: "Danh sách ngang", hint: "Mỗi bài một hàng: ảnh bên trái, chữ bên phải, hai cột trên máy tính. Hợp khi tóm tắt đủ dài để người đọc chọn bài nhanh.", preview: collectionLayoutPreviews.list },
];
// Nguồn "Thiết bị": lưới chọn thiết bị (mặc định) hoặc trình chiếu sản phẩm chính (trang chủ website iOrder EV).
const catalogHint = "Lưới thẻ ảnh vuông nền nhạt (4 cột trên máy tính, 2 cột trên điện thoại): nhãn, tên và viên thông số; rê chuột thì thẻ nhô lên, dải chữ chuyển nền xanh. Bấm thẻ sang trang chi tiết.";
const equipmentLayoutOptions: ReadonlyArray<LayoutOption<"grid" | "catalog" | "showcase">> = [
  { value: "grid", label: "Lưới thiết bị", hint: "Lưới thẻ thiết bị, bấm thẻ mở chi tiết ngay dưới hàng. Hiện tất cả thì chia theo nhóm.", preview: collectionLayoutPreviews.grid },
  { value: "catalog", label: "Lưới catalogue", hint: `${catalogHint} Nhãn là công suất (dòng thông số "Công suất…"), viên là số súng, chuẩn kết nối, cấp bảo vệ.`, preview: collectionLayoutPreviews.catalog },
  { value: "showcase", label: "Trình chiếu sản phẩm", hint: "Thanh chọn phía trên (theo dòng Công suất trong thông số, không có thì theo mã/tên), bên dưới là ảnh lớn của sản phẩm đang chọn kèm tóm tắt, thông số chính và nút xem chi tiết; tự chuyển sau 6 giây (dừng khi rê chuột, có nút tạm dừng), có mũi tên và số thứ tự. Hợp với trang chủ website iOrder EV; trên website EV chỉ hiện sản phẩm EV (slug ev-…).", preview: collectionLayoutPreviews.showcase },
];
// Nguồn Phần mềm/Giải pháp: lưới thẻ (mặc định), lưới catalogue hoặc trình chiếu (dùng Chuyên mục và Số liệu của từng sản phẩm).
const offeringLayoutOptions: ReadonlyArray<LayoutOption<"grid" | "catalog" | "showcase">> = [
  { value: "grid", label: "Lưới thẻ", hint: "Ba cột thẻ: ảnh bìa, chuyên mục, tên, tóm tắt và hai Số liệu có dấu tích.", preview: collectionLayoutPreviews.grid },
  { value: "catalog", label: "Lưới catalogue", hint: `${catalogHint} Nhãn là Chuyên mục, viên là hai Số liệu đầu tiên.`, preview: collectionLayoutPreviews.catalog },
  { value: "showcase", label: "Trình chiếu sản phẩm", hint: "Thanh chọn theo tên sản phẩm phía trên; bên dưới ảnh bìa lớn, chuyên mục, tóm tắt, tối đa 4 Số liệu có dấu tích và nút xem chi tiết; tự chuyển sau 6 giây (dừng khi rê chuột, có nút tạm dừng). Hợp với trang chủ để giới thiệu từng phần mềm.", preview: collectionLayoutPreviews.showcase },
];

/**
 * Thân thành phần đang mở, chia tab cho form ngắn lại: Nội dung | (phần đầu trang) Bố cục & ảnh | Giao diện.
 * Tab chưa mở không nằm trong form (không bị chặn lưu bởi ô ẩn). Đang tải ảnh thì khóa đổi tab để không mất upload dở.
 */
function BlockLayoutFields({ block, disabled, onChange, onUploadingChange }: { block: PageBlock; disabled?: boolean; onChange: (block: PageBlock) => void; onUploadingChange: (pending: boolean) => void }) {
  const id = useId();
  if (block.type === "hero") return <HeroFields block={block} disabled={disabled} onChange={onChange} onUploadingChange={onUploadingChange} part="media" />;
  if (block.type === "media_text") return <>
    <LayoutPicker label="Kiểu bố cục" name={id} options={mediaTextLayoutOptions} value={block.data.layout} onChange={layout => onChange({ ...block, data: { ...block.data, layout } })} />
    <AdminCheckbox checked={block.data.imagePlaceholder === true} disabled={disabled} onChange={event => onChange({ ...block, data: { ...block.data, imagePlaceholder: event.target.checked ? true : undefined } })}>Giữ chỗ cho ảnh (thêm ảnh sau)</AdminCheckbox>
    <p className="admin-help">Chưa có ảnh vẫn giữ hai cột trái/phải và hiện ô số thứ tự trên nền nhạt; thêm ảnh ở tab Nội dung là ảnh thay vào ô đó. Không bật thì khối chưa có ảnh chỉ còn chữ, căn giữa.</p>
  </>;
  // Chỉ danh sách bài viết có nhiều kiểu hiển thị; các nguồn khác (thiết bị, phần mềm…) có bố cục riêng cố định.
  if (block.type === "collection_list" && block.data.source === "equipment") return <LayoutPicker label="Kiểu hiển thị thiết bị" name={id} options={equipmentLayoutOptions} value={block.data.layout === "showcase" || block.data.layout === "catalog" ? block.data.layout : "grid"} onChange={layout => onChange({ ...block, data: { ...block.data, layout } })} />;
  if (block.type === "collection_list" && (block.data.source === "software" || block.data.source === "solution")) return <LayoutPicker label="Kiểu hiển thị sản phẩm" name={id} options={offeringLayoutOptions} value={block.data.layout === "showcase" || block.data.layout === "catalog" ? block.data.layout : "grid"} onChange={layout => onChange({ ...block, data: { ...block.data, layout } })} />;
  if (block.type === "collection_list" && block.data.source === "posts") return <LayoutPicker label="Kiểu hiển thị bài viết" name={id} options={collectionLayoutOptions} value={block.data.layout ?? "grid"} onChange={layout => onChange({ ...block, data: { ...block.data, layout } })} />;
  if (block.type === "features" || block.type === "industries" || block.type === "ecosystem") return <CardStyleField block={block} onChange={onChange} />;
  return null;
}

const componentSettingsSelection: BuilderItemSelection = { path: "component.settings", index: 0, heading: "", tab: "content" };
// Thẻ của lưới thẻ còn chọn được vị trí biểu tượng (trên hoặc bên trái chữ).
function itemIconPositionSupported(block: PageBlock, path: string) {
  return path === "items" && (block.type === "features" || block.type === "industries" || block.type === "ecosystem" || block.type === "process");
}

const iconPositionChoices = [{ value: "top", label: "Biểu tượng phía trên chữ", Icon: PanelTop }, { value: "left", label: "Biểu tượng bên trái chữ", Icon: PanelLeft }] as const;
const itemAlignChoices = [{ value: "left", label: "Căn trái", Icon: AlignLeft }, { value: "center", label: "Căn giữa", Icon: AlignCenter }, { value: "right", label: "Căn phải", Icon: AlignRight }] as const;

/** Tab "Căn chỉnh" của một mục con: chọn căn trái, giữa hoặc phải cho chữ (và biểu tượng) của riêng mục đó. */
function ItemLayoutFields({ block, selection, onChange, disabled }: { block: PageBlock; selection: BuilderItemSelection; onChange: (block: PageBlock) => void; disabled?: boolean }) {
  const collection = builderItemCollections(block).find(entry => entry.path === selection.path);
  const item = collection?.items[selection.index];
  if (!collection || !item) return <p className="admin-help">Không tìm thấy mục để chỉnh bố cục.</p>;
  const current = (item.align as ItemAlign | undefined) ?? "left";
  const patch = (change: Record<string, unknown>) => onChange(replaceBuilderItems(block, collection.path, collection.items.map((entry, index) => index === selection.index ? { ...entry, ...change } : entry)));
  const set = (align: ItemAlign) => patch({ align });
  const iconPosition = (item.iconPosition as "top" | "left" | undefined) ?? "top";
  return <>
    {itemIconPositionSupported(block, collection.path) ? <div className="admin-field">
      <span>Vị trí biểu tượng</span>
      <div aria-label="Vị trí biểu tượng" className="admin-canvas-segment" role="radiogroup">
        {iconPositionChoices.map(({ value, label, Icon }) => <button aria-checked={iconPosition === value} aria-label={label} className="admin-canvas-tool" disabled={disabled} key={value} onClick={() => patch({ iconPosition: value === "top" ? undefined : value })} role="radio" title={label} type="button"><Icon aria-hidden="true" size={16} /></button>)}
      </div>
      <AdminHelpTip className="admin-help-tip--corner" label="Giải thích vị trí biểu tượng">Áp dụng cho kiểu thẻ gọn; thẻ ảnh và thẻ lớn giữ vị trí cố định.</AdminHelpTip>
    </div> : null}
    <div className="admin-field">
    <span>Căn chữ trong mục này</span>
    <div aria-label="Căn chữ trong mục này" className="admin-canvas-segment" role="radiogroup">
      {itemAlignChoices.map(({ value, label, Icon }) => <button aria-checked={current === value} aria-label={label} className="admin-canvas-tool" disabled={disabled} key={value} onClick={() => set(value)} role="radio" title={label} type="button"><Icon aria-hidden="true" size={16} /></button>)}
    </div>
    <AdminHelpTip className="admin-help-tip--corner" label="Giải thích căn chữ trong mục">Chỉ áp dụng cho mục đang chọn. Nền, độ rộng, khoảng cách và chiều cao của cả khối chỉnh ở tab “Giao diện” của thành phần cha.</AdminHelpTip>
    </div>
  </>;
}

// Biểu tượng của tab để nhận ra ngay đang nhập nội dung, chọn bố cục hay chỉnh giao diện.
const tabIcons = { content: PencilLine, media: LayoutTemplate, appearance: Palette, itemLayout: AlignLeft } as const;
function TabIcon({ tab }: { tab: BlockTab }) {
  const Icon = tabIcons[tab];
  return <Icon aria-hidden="true" size={15} />;
}

function BlockBody({ block, disabled, onChange, onUploadingChange, itemSelection }: { itemSelection?: BuilderItemSelection | null; block: PageBlock; disabled?: boolean; onChange: (block: PageBlock) => void; onUploadingChange: (key: string, pending: boolean) => void }) {
  const [activeTab, setTab] = useState<BlockTab>("content");
  const mode = blockBodyMode(block, itemSelection);
  const { commonSettings, editingItem, alignable } = mode;
  const itemKey = itemSelection ? `${itemSelection.path}:${itemSelection.parentIndex ?? ""}:${itemSelection.index}` : "";
  const [itemTabState, setItemTabState] = useState<{ key: string; tab: "content" | "itemLayout" }>({ key: "", tab: "content" });
  const itemTab = itemTabState.key === itemKey ? itemTabState.tab : "content";
  const tab = currentBlockTab(mode, activeTab, itemTab, itemSelection);
  const bodyRef = useRef<HTMLDivElement>(null);
  useBuilderItemFilter(bodyRef, itemSelection, tab, commonSettings);
  const [uploading, setUploading] = useState(0);
  const id = useId();
  const tabs = blockBodyTabs(mode, block, itemSelection);
  const track = (key: string) => (pending: boolean) => { setUploading((count) => Math.max(0, count + (pending ? 1 : -1))); onUploadingChange(key, pending); };
  return <div className="admin-block__body" ref={bodyRef}>
    <div aria-label="Nhóm thiết lập của thành phần" className="admin-block-tabs" role="tablist">{tabs.map(([key, label]) => <button aria-controls={`${id}-panel`} aria-selected={tab === key} className="admin-block-tabs__tab" disabled={Boolean(uploading || (editingItem && !alignable)) && tab !== key} id={`${id}-${key}`} key={key} onClick={() => { if (editingItem) setItemTabState({ key: itemKey, tab: key === "itemLayout" ? "itemLayout" : "content" }); else setTab(key); }} role="tab" title={uploading && tab !== key ? "Đang tải ảnh, đợi xong rồi chuyển tab" : undefined} type="button"><TabIcon tab={key} />{label}</button>)}</div>
    <fieldset disabled={disabled} aria-labelledby={`${id}-${tab}`} className="admin-block-tabs__panel" id={`${id}-panel`} role="tabpanel">
      {tab === "content" ? <BlockFields block={block} disabled={disabled} onUploadingChange={track("content")} onChange={onChange} /> : null}
      {tab === "itemLayout" && itemSelection ? <ItemLayoutFields block={block} disabled={disabled} onChange={onChange} selection={itemSelection} /> : null}
      {tab === "media" ? <BlockLayoutFields block={block} disabled={disabled} onChange={onChange} onUploadingChange={track("appearance")} /> : null}
      {tab === "appearance" ? <>
        {block.type === "hero" ? <HeroToneField block={block} disabled={disabled} onChange={onChange} /> : null}
        <BlockAppearanceFields block={block} disabled={disabled} onChange={onChange} onUploadingChange={track("appearance")} />
        <label className="admin-field">Tên thành phần trong CMS<input maxLength={120} onChange={event => onChange({ ...block, appearance: { ...defaultAppearance, ...block.appearance, adminLabel: event.target.value } })} placeholder={blockLabel(block.type)} value={block.appearance?.adminLabel ?? ""} /><span className="admin-help">Chỉ dùng để nhận diện trong CMS; để trống để dùng tên mặc định.</span></label>
      </> : null}
    </fieldset>
  </div>;
}

/** Mục cố định ngoài danh sách khối: `detail` là tab "Nội dung"; có `layoutDetail` thì thêm tab "Bố cục & giao diện". */
/**
 * `onToggleHidden`: có thì phần cố định "xóa" được (gỡ khỏi trang, nội dung và giao diện vẫn giữ để khôi phục); không có (phần đầu trang) thì bắt buộc.
 * `onToggleLocked`: khóa chỉnh sửa, form của phần bị khóa không sửa được cho tới khi mở khóa.
 */
export type FixedSection = { label: string; detail: ReactNode; layoutDetail?: ReactNode; hidden?: boolean; onToggleHidden?: () => void; locked?: boolean; onToggleLocked?: () => void };

// Tên mục con đang chọn (thẻ, câu hỏi, gói…) để tiêu đề bảng thuộc tính nói rõ đang sửa cấp nào; thiết lập chung của khối thì không có tên.
function activeChildLabel(block: PageBlock | undefined, item: BuilderItemSelection | null) {
  if (!block || !item || item.path === "component.settings" || item.path === "hero.layout") return null;
  if (item.path === "hero.primary") return "Mục trượt 1";
  const entry = builderItemCollections(block).find(collection => collection.path === item.path)?.items[item.index];
  return entry ? builderItemLabel(entry, item.index) : null;
}

// Tiêu đề thật của thành phần như khách thấy trên website, để phân biệt các phần cùng loại (ví dụ ba "Lưới thẻ").
export function blockTitle(block: PageBlock) {
  const data = block.data as { title?: string | null; heading?: string | null; alt?: string | null; caption?: string | null };
  const title = (data.title || data.heading || data.alt || data.caption || "").trim();
  if (title || block.type !== "collection_list") return title;
  return collectionSources.find((source) => source.value === block.data.source)?.label ?? "";
}

// Một dòng trong danh sách thành phần: số thứ tự, tiêu đề (hoặc tên đặt trong CMS), loại, khóa và trạng thái ẩn.
function BlockToggleContent({ block, number }: { block: PageBlock; number: number }) {
  const type = blockLabel(block.type);
  const heading = block.appearance?.adminLabel?.trim() || blockTitle(block) || type;
  return <>
    <span className="admin-block__index">{number}</span>
    <span className="admin-block__text"><strong title={heading}>{heading}</strong>{heading === type ? null : <small>{type}</small>}</span>
    {block.appearance?.locked ? <Lock aria-label="Đang khóa chỉnh sửa" className="admin-block__locked" size={13} /> : null}
    {!block.isEnabled ? <AdminStatusBadge>Đang ẩn</AdminStatusBadge> : null}
    <ChevronRight aria-hidden="true" className="admin-block__go" size={16} />
  </>;
}

// Dòng của một phần cố định (đầu hoặc cuối danh sách) trong danh sách thành phần; `caption` nói rõ cố định ở đầu hay cuối.
function FixedSectionRow({ section, id, active, number, caption, readOnly, disabled, onSelect, onRemove }: { section: FixedSection; id: string; active: boolean; number: number; caption: string; readOnly: boolean; disabled?: boolean; onSelect: () => void; onRemove: () => void }) {
  return <li className={active ? "admin-block admin-block--open" : "admin-block"} id={id}>
    <div className="admin-block__head">
      <span className="admin-drag-handle admin-drag-handle--disabled" />
      <button aria-current={active ? "true" : undefined} className="admin-block__toggle" onClick={onSelect} type="button">
        <span className="admin-block__index">{number}</span>
        <span className="admin-block__text"><strong>{section.label}</strong><small>{caption}</small></span>
        {section.locked ? <Lock aria-label="Đang khóa chỉnh sửa" className="admin-block__locked" size={13} /> : null}
        <ChevronRight aria-hidden="true" className="admin-block__go" size={16} />
      </button>
      {!readOnly ? <FixedSectionActions disabled={disabled} onRemove={onRemove} row section={section} /> : null}
    </div>
  </li>;
}

// Phần đầu trang không có `onToggleHidden`: nút xóa mờ kèm lý do thay vì để trống.
const requiredTitle = "Phần bắt buộc: mỗi trang chỉ có một phần đầu trang (tiêu đề chính) nên không xóa hay nhân bản được";
function FixedSectionActions({ section, disabled, row = false, onRemove }: { section: FixedSection; disabled?: boolean; row?: boolean; onRemove: () => void }) {
  return <div className={row ? "admin-block__actions admin-block__actions--row" : "admin-block__actions"}>
    {section.onToggleLocked ? <button aria-label={section.locked ? `Mở khóa chỉnh sửa ${section.label}` : `Khóa chỉnh sửa ${section.label}`} aria-pressed={Boolean(section.locked)} className="admin-content-actions__button" disabled={disabled} onClick={section.onToggleLocked} title={section.locked ? "Mở khóa chỉnh sửa" : "Khóa chỉnh sửa (không sửa nhầm được)"} type="button">{section.locked ? <Lock aria-hidden="true" /> : <LockOpen aria-hidden="true" />}</button> : null}
    {!section.onToggleHidden ? <button aria-label={requiredTitle} className="admin-content-actions__button admin-content-actions__delete" disabled title={requiredTitle} type="button"><Trash2 aria-hidden="true" /></button>
      : section.hidden ? <button aria-label={`Hiện lại ${section.label}`} className="admin-content-actions__button" disabled={disabled} onClick={section.onToggleHidden} title="Hiện lại trên website" type="button"><EyeOff aria-hidden="true" /></button>
      : <button aria-label={`Xóa ${section.label} khỏi trang`} className="admin-content-actions__button admin-content-actions__delete" disabled={disabled || section.locked} onClick={onRemove} title={section.locked ? "Đang khóa: mở khóa để xóa" : "Xóa khỏi trang (giữ nội dung để khôi phục)"} type="button"><Trash2 aria-hidden="true" /></button>}
  </div>;
}

function FixedSectionBody({ section }: { section: FixedSection }) {
  const [tab, setTab] = useState<"info" | "layout">("info");
  const id = useId();
  if (!section.layoutDetail) return <div className="admin-blocks__lead"><fieldset className="admin-fieldset-lock" disabled={Boolean(section.locked)}>{section.detail}</fieldset></div>;
  const tabs: ReadonlyArray<readonly ["info" | "layout", string]> = [["info", "Nội dung"], ["layout", "Bố cục & giao diện"]];
  return <div className="admin-block__body">
    <div aria-label="Nhóm thiết lập của thành phần" className="admin-block-tabs" role="tablist">{tabs.map(([key, label]) => <button aria-controls={`${id}-panel`} aria-selected={tab === key} className="admin-block-tabs__tab" id={`${id}-${key}`} key={key} onClick={() => setTab(key)} role="tab" type="button"><TabIcon tab={key === "info" ? "content" : "media"} />{label}</button>)}</div>
    <div aria-labelledby={`${id}-${tab}`} className="admin-blocks__lead" id={`${id}-panel`} role="tabpanel"><fieldset className="admin-fieldset-lock" disabled={Boolean(section.locked)}>{tab === "info" ? section.detail : section.layoutDetail}</fieldset></div>
  </div>;
}

type FixedList = ReadonlyArray<FixedSection> | undefined;

/** Chỉ số đang mở hợp lệ: thành phần (>= 0) không vượt quá danh sách; số âm (phần cố định) và null giữ nguyên. */
function clampOpenIndex(requested: number | null, count: number) {
  if (requested === null || requested < 0) return requested;
  return count ? Math.min(requested, count - 1) : null;
}

// Mục cố định (đầu hoặc cuối danh sách) theo chỉ số âm: -1…-9 là phần đầu, -11… là phần cuối.
// Phần cố định đã xóa khỏi bố cục không còn dòng, không chọn được; khôi phục ở mục "Phần đã xóa".
function fixedSectionAt(leads: FixedList, tails: FixedList, index: number | null) {
  if (index === null || index >= 0) return undefined;
  const section = index <= -11 ? tails?.[-index - 11] : leads?.[-index - 1];
  return section?.hidden ? undefined : section;
}

function visibleCount(list: FixedList) {
  return list?.filter((section) => !section.hidden).length ?? 0;
}

function visibleBefore(list: FixedList, index: number) {
  return list?.slice(0, index).filter((section) => !section.hidden).length ?? 0;
}

function removedFixedSections(leads: FixedList, tails: FixedList) {
  return [...(leads ?? []), ...(tails ?? [])].filter((section) => section.hidden && section.onToggleHidden);
}

// Phần đầu trang luôn ở đầu: trang danh sách, và trang chi tiết cho phép thêm thành phần này (sản phẩm, giải pháp, dịch vụ).
function isPinnedHero(listing: boolean, allowedTypes: readonly BlockType[] | undefined, blocks: PageBlock[]) {
  return (listing || Boolean(allowedTypes?.includes("hero"))) && blocks[0]?.type === "hero";
}

function canAddBlockType(type: BlockType, allowedTypes: readonly BlockType[] | undefined, listing: boolean) {
  return (!allowedTypes || allowedTypes.includes(type)) && (!listing || type === "hero" || listingBlockTypes.has(type));
}

const fixedThumbnail = (label: string) => /tư vấn/i.test(label) ? "cta" : /thông số/i.test(label) ? "grouped_list" : "collection_list";

// Phần cố định đã xóa khỏi bố cục quay lại qua "Thêm thành phần" (nhóm "Phần đã xóa"), giữ nguyên nội dung và giao diện cũ.
function removedLibraryItems(removedFixed: FixedSection[]) {
  return removedFixed.map((section) => ({ value: `fixed:${section.label}`, label: section.label, description: "Thêm lại phần đã xóa, giữ nội dung và giao diện cũ.", group: "Phần đã xóa", thumbnail: fixedThumbnail(section.label) }));
}

function heroDisabledReason(type: BlockType, hasHero: boolean) {
  return type === "hero" && hasHero ? "Trang đã có phần đầu trang (mỗi trang một phần). Muốn đổi kiểu: mở phần đầu trang trong danh sách, chọn tab “Bố cục”." : undefined;
}

function libraryItemsFor(canAddType: (type: BlockType) => boolean, hasHero: boolean, removedItems: ReturnType<typeof removedLibraryItems>) {
  return [...libraryBlockOptions.filter((option) => canAddType(option.type)).map((option) => ({ value: option.id, label: option.label, description: option.description, group: option.group, thumbnail: option.id, disabledReason: heroDisabledReason(option.type, hasHero) })), ...removedItems];
}

function blocksClassName(layout: NonNullable<PageBlocksEditorProps["layout"]>, editing: boolean) {
  if (layout === "builder") return `admin-blocks admin-blocks--split admin-blocks--builder${editing ? " admin-blocks--editing" : ""}`;
  return layout === "split" ? "admin-blocks admin-blocks--split" : "admin-blocks";
}

/** Các dòng phần cố định (đầu hoặc cuối danh sách); `base` 1 cho phần đầu, 11 cho phần cuối (chỉ số -(base + i)). */
function FixedRows({ sections, base, caption, keyPrefix, numberOffset, openIndex, locked, readOnly, onRemove, onSelect }: { sections: FixedList; base: number; caption: string; keyPrefix: string; numberOffset: number; openIndex: number | null; locked: boolean | undefined; readOnly: boolean; onRemove: (section: FixedSection) => void; onSelect: (index: number) => void }) {
  return sections?.map((section, index) => section.hidden ? null : <FixedSectionRow active={openIndex === -index - base} caption={caption} disabled={locked} id={`page-block--${index + base}`} key={`${keyPrefix}-${index}`} number={numberOffset + visibleBefore(sections, index) + 1} onRemove={() => onRemove(section)} onSelect={() => onSelect(-index - base)} readOnly={readOnly} section={section} />) ?? null;
}

function PresetPicker({ presets, locked, canAddType, hasHero, onAdd }: { presets: ReadonlyArray<PageBlockPreset>; locked: boolean | undefined; canAddType: (type: BlockType) => boolean; hasHero: boolean; onAdd: (preset: PageBlockPreset) => void }) {
  return <section aria-label="Mẫu bố cục nhanh" className="admin-page-presets">
    <div className="admin-page-presets__heading"><div className="admin-label-row"><strong>Bố cục nhanh</strong><AdminHelpTip label="Giải thích: Bố cục nhanh">Thêm sẵn một nhóm thành phần theo mục đích trang. Bạn có thể sửa, đổi thứ tự hoặc xóa từng phần sau đó.</AdminHelpTip></div></div>
    <div className="admin-page-presets__grid">{presets.map((preset) => <button disabled={locked} key={preset.id} onClick={() => onAdd(preset)} type="button"><strong>{preset.label}</strong><small>{preset.description}</small><span>{preset.types.filter((type) => canAddType(type) && (type !== "hero" || !hasHero)).length} thành phần</span></button>)}</div>
  </section>;
}

/** Bảng thuộc tính (bố cục chia đôi/trình dựng): phần cố định đang chọn, thành phần đang chọn, hoặc lời nhắc khi chưa có gì. */
function BlockDetail({ fixed, openIndex, selectedBlock, backLink, readOnly, locked, disabled, childLabel, activeItem, renderActions, onRemoveFixed, onClearItem, onUpdate, onSelectItem, onUploading }: {
  fixed: FixedSection | undefined;
  openIndex: number | null;
  selectedBlock: PageBlock | undefined;
  backLink: ReactNode;
  readOnly: boolean;
  locked: boolean | undefined;
  disabled: boolean | undefined;
  childLabel: string | null | undefined;
  activeItem: BuilderItemSelection | null;
  renderActions: (block: PageBlock, index: number) => ReactNode;
  onRemoveFixed: (section: FixedSection) => void;
  onClearItem: () => void;
  onUpdate: (index: number, block: PageBlock) => void;
  onSelectItem: (index: number, item: BuilderItemSelection | null) => void;
  onUploading: (key: string, pending: boolean) => void;
}) {
  if (fixed) return <>
    <header>{backLink}<div className="admin-blocks__editing"><h3>{fixed.label}</h3></div>{!readOnly ? <FixedSectionActions disabled={locked} onRemove={() => onRemoveFixed(fixed)} section={fixed} /> : null}</header>
    <FixedSectionBody key={openIndex} section={fixed} />
  </>;
  if (!selectedBlock || openIndex === null) return <p className="admin-help">Thêm thành phần để bắt đầu nhập nội dung.</p>;
  return <>
    <header>{backLink}<div className="admin-blocks__editing"><h3>{childLabel ? <><button className="admin-link" onClick={onClearItem} title="Quay lại thiết lập của cả khối" type="button">{blockDisplayName(selectedBlock)}</button> › <span>{childLabel}</span></> : blockDisplayName(selectedBlock)}</h3></div>{renderActions(selectedBlock, openIndex)}</header>
    {builderItemCollections(selectedBlock).length ? <details className="admin-blocks__outline" key={`outline-${openIndex}`}>
      <summary>Sắp xếp, ẩn hoặc nhân bản từng mục</summary>
      <BuilderItemsTree block={selectedBlock} active={activeItem} disabled={disabled} readOnly={readOnly} onChange={next => onUpdate(openIndex, next)} onSelect={item => onSelectItem(openIndex, item)} />
    </details> : null}
    <BlockBody itemSelection={activeItem ?? componentSettingsSelection} key={`${selectedBlock.type}-${openIndex}`} block={selectedBlock} disabled={locked || Boolean(selectedBlock.appearance?.locked)} onChange={next => onUpdate(openIndex, next)} onUploadingChange={(key, pending) => onUploading(`${openIndex}:${key}`, pending)} />
  </>;
}

export function PageBlocksEditor({ blocks, onChange, disabled, onUploadingChange, listing = false, showGroupPicker = false, readOnly = false, allowedTypes, layout = "accordion", preview, leads, tails, selectionRequest, openIndex: openIndexProp, onOpenIndexChange }: PageBlocksEditorProps) {
  const locked = disabled || readOnly;
  const uploads = useRef(new Set<string>());
  const blockList = useRef<HTMLOListElement>(null);
  const detailPanel = useRef<HTMLElement>(null);
  const { itemSelection, setItemSelection } = useBuilderCanvasSelection({ layout, blocks, selectionRequest, detailPanel });
  const backButton = useRef<HTMLButtonElement>(null);
  const { confirm } = useAdminConfirm();
  const [internalOpen, setInternalOpen] = useState<number | null>(blocks.length ? 0 : null);
  const controlled = openIndexProp !== undefined;
  const requestedIndex = controlled ? openIndexProp : internalOpen;
  // Trình dựng: không chọn gì (null) thì cột trái là danh sách; chọn một thành phần thì cột đó thành ô sửa của nó.
  const openIndex = clampOpenIndex(requestedIndex, blocks.length);
  // Chọn phần mới (từ danh sách hoặc bấm trên bản xem trước) thì ô sửa cuộn về đầu và danh sách cuộn tới phần đó.
  useEffect(() => {
    if (layout !== "builder") return;
    detailPanel.current?.scrollTo({ top: 0 });
    if (openIndex !== null) document.getElementById(`page-block-${openIndex}`)?.scrollIntoView({ block: "nearest" });
  }, [layout, openIndex, itemSelection]);
  const fixedAt = (index: number | null) => fixedSectionAt(leads, tails, index);
  const visibleLeadCount = visibleCount(leads);
  const removedFixed = removedFixedSections(leads, tails);
  const setOpenIndex = (next: number | null | ((current: number | null) => number | null)) => {
    setItemSelection(null);
    const value = typeof next === "function" ? next(openIndex) : next;
    if (controlled) onOpenIndexChange?.(value); else setInternalOpen(value);
  };
  // Mở từ danh sách thì đưa con trỏ tới nút quay lại; quay lại thì trả con trỏ về đúng dòng vừa sửa.
  const openFromList = (index: number) => { setOpenIndex(index); requestAnimationFrame(() => backButton.current?.focus()); };
  const backToList = () => {
    const from = openIndex;
    setOpenIndex(null);
    requestAnimationFrame(() => document.getElementById(`page-block-${from}`)?.querySelector<HTMLElement>(".admin-block__toggle")?.focus());
  };
  const pinnedHero = isPinnedHero(listing, allowedTypes, blocks);
  const hasHero = blocks.some((block) => block.type === "hero");
  const canAddType = (type: BlockType) => canAddBlockType(type, allowedTypes, listing);
  const presets = pageBlockPresets.filter((preset) => preset.types.some(canAddType));
  const removedItems = removedLibraryItems(removedFixed);
  const libraryItems = libraryItemsFor(canAddType, hasHero, removedItems);

  function reportUploading(key: string, pending: boolean) {
    if (pending) uploads.current.add(key);
    else uploads.current.delete(key);
    onUploadingChange?.(uploads.current.size > 0);
  }
  function update(index: number, block: PageBlock) {
    // Form khóa trong lúc tải ảnh; vẫn nhận kết quả tải của đúng thành phần đang chờ.
    const attachingUpload = Array.from(uploads.current).some(key => key.startsWith(`${index}:`));
    if (readOnly || (disabled && !attachingUpload)) return;
    onChange(blocks.map((item, itemIndex) => itemIndex === index ? block : item));
  }
  function move(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (locked || blocks[index]?.appearance?.locked || uploads.current.size || target < 0 || target >= blocks.length || (pinnedHero && (index === 0 || target === 0))) return;
    onChange(changePosition(blocks, index, direction));
    setOpenIndex((current) => current === index ? target : current === target ? index : current);
    requestAnimationFrame(() => blockList.current?.children[target + visibleLeadCount]?.querySelector<HTMLElement>("[data-drag-handle]")?.focus());
  }
  // Kéo thả: khối mở đang chỉnh vẫn mở sau khi đổi chỗ; khối mở đầu cố định không kéo và không thả lên trước nó.
  const drag = useDragReorder({
    touch: true,
    canDrag: (index) => !locked && !blocks[index]?.appearance?.locked && !(pinnedHero && index === 0),
    canDropOn: (_from, target, position) => !(pinnedHero && target === 0 && position === "before"),
    onDrop: (from, target, position) => {
      if (uploads.current.size) return;
      const openBlock = openIndex === null ? null : blocks[openIndex];
      const next = reorder(blocks, from, target, pinnedHero && target === 0 ? "after" : position);
      onChange(next);
      setOpenIndex(fixedAt(openIndex) ? openIndex : openBlock ? next.indexOf(openBlock) : null);
    },
  });
  async function remove(index: number) {
    if (uploads.current.size) return;
    if (!await confirm({ title: "Xóa thành phần", message: `Xóa “${blockLabel(blocks[index].type)}” khỏi trang? Nội dung của thành phần này sẽ mất khi lưu.`, confirmLabel: "Xóa", tone: "danger" })) return;
    onChange(blocks.filter((_, itemIndex) => itemIndex !== index));
    setOpenIndex((current) => current === null || current === index ? null : current > index ? current - 1 : current);
  }
  async function removeFixed(section: FixedSection) {
    if (!section.onToggleHidden || section.locked) return;
    if (!await confirm({ title: "Xóa phần khỏi trang", message: `Xóa “${section.label}” khỏi bố cục trang? Phần này không còn hiện trên website. Nội dung và giao diện đã chọn vẫn được giữ, muốn có lại thì bấm “Thêm thành phần” rồi chọn trong nhóm “Phần đã xóa”.`, confirmLabel: "Xóa", tone: "danger" })) return;
    if (fixedAt(openIndex) === section) setOpenIndex(null);
    section.onToggleHidden();
  }
  function toggleLock(index: number) {
    const block = blocks[index];
    update(index, { ...block, appearance: { ...defaultAppearance, ...block.appearance, locked: block.appearance?.locked ? undefined : true } });
  }
  function duplicate(index: number) {
    if (uploads.current.size) return;
    onChange([...blocks.slice(0, index + 1), duplicateBlock(blocks[index]), ...blocks.slice(index + 1)]);
    setOpenIndex(index + 1);
  }
  function addLibraryItem(id: string) {
    if (uploads.current.size) return;
    if (id.startsWith("fixed:")) { removedFixed.find((section) => `fixed:${section.label}` === id)?.onToggleHidden?.(); return; }
    const option = libraryBlockOptions.find((item) => item.id === id);
    if (!option || !canAddType(option.type)) return;
    const block = libraryBlock(id, option.type);
    const next = option.type === "hero" ? [block, ...blocks] : [...blocks, block];
    onChange(next);
    setOpenIndex(option.type === "hero" ? 0 : next.length - 1);
  }
  function addPreset(preset: PageBlockPreset) {
    if (uploads.current.size) return;
    const types = preset.types.filter((type) => canAddType(type) && (type !== "hero" || !hasHero));
    const hero = types.includes("hero") ? newBlock("hero") : null;
    const rest = types.filter((type) => type !== "hero").map((type) => newBlock(type));
    const next = hero ? [hero, ...blocks, ...rest] : [...blocks, ...rest];
    onChange(next);
    setOpenIndex(hero ? 0 : blocks.length);
  }

  // `row`: bản gọn ngay trên dòng của danh sách thành phần (ẩn/hiện + xóa, luôn hiện mờ, rõ hơn khi rê chuột hoặc chọn dòng); bản đầy đủ nằm ở tiêu đề bảng chỉnh sửa.
  function renderActions(block: PageBlock, index: number, row = false) {
    const pinned = pinnedHero && index === 0;
    const blockLocked = Boolean(block.appearance?.locked);
    return <div className={row ? "admin-block__actions admin-block__actions--row" : "admin-block__actions"}>
              <button aria-label={blockLocked ? `Mở khóa chỉnh sửa ${blockLabel(block.type)}` : `Khóa chỉnh sửa ${blockLabel(block.type)}`} aria-pressed={blockLocked} className="admin-content-actions__button" disabled={locked} onClick={() => toggleLock(index)} title={blockLocked ? "Mở khóa chỉnh sửa" : "Khóa chỉnh sửa (không sửa nhầm được)"} type="button">{blockLocked ? <Lock aria-hidden="true" /> : <LockOpen aria-hidden="true" />}</button>
              <button aria-label={block.isEnabled ? `Ẩn ${blockLabel(block.type)}` : `Hiện ${blockLabel(block.type)}`} aria-pressed={!block.isEnabled} className="admin-content-actions__button" disabled={locked || pinned || blockLocked} onClick={() => update(index, { ...block, isEnabled: !block.isEnabled })} title={block.isEnabled ? "Ẩn khỏi website" : "Hiện trên website"} type="button">{block.isEnabled ? <Eye aria-hidden="true" /> : <EyeOff aria-hidden="true" />}</button>
              {row ? null : <button aria-label={`Nhân bản ${blockLabel(block.type)}`} className="admin-content-actions__button" disabled={locked || block.type === "hero"} onClick={() => duplicate(index)} title={block.type === "hero" ? "Mỗi trang chỉ có một phần đầu trang" : "Nhân bản (chèn bản sao ngay dưới)"} type="button"><CopyPlus aria-hidden="true" /></button>}
              <button aria-label={`Xóa ${blockLabel(block.type)}`} className="admin-content-actions__button admin-content-actions__delete" disabled={locked || pinned || blockLocked} onClick={() => void remove(index)} title="Xóa thành phần" type="button"><Trash2 aria-hidden="true" /></button>
            </div>;
  }
  // Số dòng đang có trong danh sách, tính cả phần cố định (trang thiết bị, sản phẩm… có phần cố định dù chưa thêm thành phần nào).
  const sectionCount = blocks.length + visibleLeadCount + visibleCount(tails);
  const selectedBlock = openIndex === null ? undefined : blocks[openIndex];
  // Tên mục con đang chọn (thẻ, câu hỏi, gói…) để tiêu đề bảng thuộc tính nói rõ đang sửa cấp nào.
  const activeItem = itemSelection?.section === openIndex ? itemSelection.item : null;
  const childLabel = activeChildLabel(selectedBlock, activeItem);
  const editing = Boolean(fixedAt(openIndex) || selectedBlock);
  const backLink = layout === "builder" ? <button className="admin-blocks__back" onClick={backToList} ref={backButton} type="button"><ChevronLeft aria-hidden="true" size={16} />Tất cả thành phần</button> : null;
  const pickerLayout = showGroupPicker && layout !== "builder";
  return <section className={blocksClassName(layout, editing)}>
    <div className="admin-blocks__navigation">
    {layout !== "accordion" ? <h3>Thành phần ({sectionCount})</h3> : null}
    {pickerLayout && blocks.length === 0 ? <PresetPicker canAddType={canAddType} hasHero={hasHero} locked={locked} onAdd={addPreset} presets={presets} /> : null}
    <ol className="admin-blocks__list" ref={blockList}>
      <FixedRows base={1} caption="Cố định đầu trang" keyPrefix="lead" locked={locked} numberOffset={0} onRemove={(section) => void removeFixed(section)} onSelect={openFromList} openIndex={openIndex} readOnly={readOnly} sections={leads} />
      {blocks.map((block, index) => {
        const pinned = pinnedHero && index === 0;
        const open = openIndex === index;
        return <li className={open ? "admin-block admin-block--open" : "admin-block"} id={`page-block-${index}`} key={`${block.type}-${index}`} {...drag.itemProps(index)}>
          <div className="admin-block__head">
            {pinned ? <span className="admin-drag-handle admin-drag-handle--disabled" /> : <button aria-label={`Sắp xếp ${blockLabel(block.type)} ${index + 1}`} className="admin-drag-handle" disabled={locked || Boolean(block.appearance?.locked)} {...drag.handleProps(index)} onKeyDown={event => { if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) { event.preventDefault(); move(index, event.key === "ArrowUp" ? -1 : 1); } }} title="Kéo để sắp xếp; bàn phím dùng Alt + phím lên/xuống" type="button"><GripVertical aria-hidden="true" size={15} /></button>}
            <button aria-current={layout !== "accordion" && open ? "true" : undefined} aria-expanded={layout === "accordion" ? open : undefined} className="admin-block__toggle" onClick={() => layout === "builder" ? openFromList(index) : setOpenIndex(layout !== "accordion" ? index : open ? null : index)} type="button">
              <BlockToggleContent block={block} number={index + visibleLeadCount + 1} />
            </button>
            {layout === "accordion" ? renderActions(block, index) : !readOnly ? renderActions(block, index, true) : null}
          </div>
          {open && layout === "accordion" ? <BlockBody block={block} disabled={locked || Boolean(block.appearance?.locked)} onChange={next => update(index, next)} onUploadingChange={(key, pending) => reportUploading(`${index}:${key}`, pending)} /> : null}
        </li>;
      })}
      <FixedRows base={11} caption="Cố định cuối trang" keyPrefix="tail" locked={locked} numberOffset={visibleLeadCount + blocks.length} onRemove={(section) => void removeFixed(section)} onSelect={openFromList} openIndex={openIndex} readOnly={readOnly} sections={tails} />
    </ol>
    {sectionCount === 0 ? <p className="admin-help">Trang đang trống. Bắt đầu bằng một khối ở nhóm “Mở đầu”, rồi thêm các khối nội dung bên dưới.</p> : null}
    <BlockLibrary disabled={locked} groups={removedItems.length ? [...blockGroups, "Phần đã xóa"] : blockGroups} items={libraryItems} onPick={addLibraryItem} showGroupPicker={pickerLayout} />
    </div>
    {preview}
    {layout !== "accordion" ? <section aria-label="Chỉnh sửa thành phần" className="admin-blocks__detail" ref={detailPanel}><BlockDetail activeItem={activeItem} backLink={backLink} childLabel={childLabel} disabled={disabled} fixed={fixedAt(openIndex)} locked={locked} onClearItem={() => setItemSelection(null)} onRemoveFixed={(section) => void removeFixed(section)} onSelectItem={(index, item) => setItemSelection(item ? { section: index, item } : null)} onUpdate={update} onUploading={reportUploading} openIndex={openIndex} readOnly={readOnly} renderActions={renderActions} selectedBlock={selectedBlock} /></section> : null}
  </section>;
}
