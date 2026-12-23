"use client";
import { ContentSeoEditor } from "./content-seo-editor";
import { CmsPageBuilder } from "./cms-page-builder";
import { requestAdminJson } from "@/lib/admin-api";
import { formatDisplayDateTime, formatLocalDateTime } from "@/lib/local-date-time";
import { toSlug } from "@/lib/slug";

import { Plus } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { MediaPicker } from "./media-picker";
import { RevisionHistory } from "./revision-history";
import { PublishedPreviewLink, offeringCatalogPaths } from "./published-preview-link";
import { AdminButton } from "./ui/admin-button";
import { AdminInput } from "./ui/admin-input";
import { AdminEditorOutline } from "./ui/admin-editor-section";
import { AdminEditorViewTabs, useEditorViews } from "./ui/admin-editor-views";
import { AdminHintedField } from "./ui/admin-help-tip";
import { useEditPathRequest } from "./ui/admin-detail-panel";
import { AdminEditorActions } from "./ui/admin-editor-actions";
import { AdminNotice, AdminStatusBadge } from "./ui/admin-feedback";
import { AdminListEditor, AdminListRowControls, moveListItem, type FaqItem } from "./ui/admin-list-editor";
import { ContentStatusChoice, PrepublishHints, contentStatusBadge, contentSubmitLabel } from "./ui/content-status-choice";
import { SeoAssistant } from "./ui/seo-assistant";
import { useUnsavedChanges } from "./ui/use-unsaved-changes";
import { useNavigationGuard } from "./ui/use-navigation-guard";
import { useRevisionRestore } from "./ui/use-revision-restore";

import { seoChecks, seoPrepublishIssues, truncateAtWord } from "@iorder/shared/server/shared/seo";
import { adminOfferingInputSchema, offeringInputProblem, type AdminOffering, type AdminOfferingInput, type PublicOfferingType } from "@iorder/shared/server/offerings/offering-content.contract";
import { AppearanceEditor, defaultAppearance } from "./block-appearance-fields";
import { detailHeroLayoutSchema } from "@iorder/shared/server/shared/appearance";
import { DetailHeroLayoutFields } from "./ui/detail-hero-layout-fields";
import { pageBlockInputSchema, type PageBlock } from "@iorder/shared/server/pages/pages.contract";
import { withOfferingHero } from "@iorder/shared/server/offerings/offering-hero";
import { useAdminPermissions } from "./ui/admin-permissions";
import { blockLabel, blockSummary } from "./page-blocks-editor";
import { AdminCheckbox } from "./ui/admin-checkbox";
import { AdminSlugField } from "./ui/admin-slug-field";

const offeringBlockTypes = ["hero", "columns", "media_text", "features", "process", "grouped_list", "stats", "testimonials", "partners", "faq", "cta", "lead_form", "rich_text", "image", "video", "pricing", "collection_list"] as const satisfies readonly PageBlock["type"][];

type LinkItem = { title: string; href: string };

const inputClassName = "admin-input";
const labelClassName = "admin-field";
const summaryLimit = 200;


function nullableText(value: string) {
  const trimmed = value.trim();
  return trimmed || null;
}

function dateTimeOrNull(value: string) {
  return value ? new Date(value) : null;
}

function filledLines(items: string[]) {
  return items.map((item) => item.trim()).filter(Boolean);
}

function offeringBlocksFromLegacy(offering: AdminOffering): PageBlock[] {
  if (offering.content.blocks) return offering.content.blocks;
  const content = offering.content;
  const blocks: PageBlock[] = [];
  function add(block: unknown) { blocks.push(pageBlockInputSchema.parse(block)); }
  if (content.description) add({ type: "media_text", isEnabled: true, appearance: content.appearance.overview, data: { layout: "image_right", tone: "light", eyebrow: "Tổng quan", title: "Tổng quan", description: content.description, bullets: [content.bestFor ? `Phù hợp với: ${content.bestFor}` : "", content.keyValue ? `Giá trị nổi bật: ${content.keyValue}` : ""].filter(Boolean), mediaId: offering.coverMediaId, primaryAction: null, secondaryAction: null } });
  if (content.features.length) add({ type: "features", isEnabled: true, data: { eyebrow: "Tính năng", title: "Tính năng chính", description: null, items: content.features.map((title) => ({ title, description: "", href: null })) } });
  if (content.benefits.length) add({ type: "features", isEnabled: true, appearance: content.appearance.benefits, data: { eyebrow: "Lợi ích", title: "Lợi ích mang lại", description: null, items: content.benefits.map((title) => ({ title, description: "", href: null })) } });
  if (content.pricing) add({ type: "pricing", isEnabled: true, appearance: content.appearance.pricing, data: content.pricing });
  if (content.faq.length) add({ type: "faq", isEnabled: true, data: { eyebrow: "Hỏi đáp", title: "Câu hỏi thường gặp", items: content.faq.map(([question, answer]) => ({ question, answer })) } });
  return blocks;
}

function offeringBlockText(blocks: PageBlock[]) {
  const hiddenKeys = new Set(["href", "mediaId", "backgroundMediaId", "icon", "type", "id", "tone", "layout", "isEnabled", "appearance"]);
  function flatten(value: unknown, key = ""): string[] {
    if (hiddenKeys.has(key)) return [];
    if (typeof value === "string") return value.trim() ? [value.trim()] : [];
    if (typeof value === "number") return [String(value)];
    if (Array.isArray(value)) return value.flatMap((item) => flatten(item));
    if (value && typeof value === "object") return Object.entries(value).flatMap(([childKey, child]) => flatten(child, childKey));
    return [];
  }
  return blocks.filter((block) => block.isEnabled).flatMap((block) => flatten(block.data)).join(" ");
}

// Liên kết liên quan: chỉ có chữ thì website hiện chữ, có thêm đường dẫn thì hiện thành liên kết.
function OfferingLinksEditor({ items, onChange }: { items: LinkItem[]; onChange: (items: LinkItem[]) => void }) {
  function patch(index: number, value: Partial<LinkItem>) {
    onChange(items.map((item, itemIndex) => itemIndex === index ? { ...item, ...value } : item));
  }
  return <div className="admin-list-editor">
    {items.length ? <ol className="admin-list-editor__rows">{items.map((item, index) => <li className="admin-list-editor__row admin-list-editor__row--faq" key={index}>
      <span aria-hidden="true" className="admin-list-editor__index">{index + 1}</span>
      <span className="admin-list-editor__pair admin-form-grid">
        <input aria-label={`Tên mục ${index + 1}`} className={inputClassName} maxLength={500} onChange={(event) => patch(index, { title: event.target.value })} placeholder="Tên hiển thị" value={item.title} />
        <input aria-label={`Đường dẫn mục ${index + 1}`} className={inputClassName} onChange={(event) => patch(index, { href: event.target.value })} pattern="(/(?!/)|https?://).*" placeholder="/contact hoặc https://… (không bắt buộc)" title="Bắt đầu bằng / hoặc https://" value={item.href} />
      </span>
      <AdminListRowControls index={index} label={`mục ${index + 1}`} length={items.length} onMove={(direction) => onChange(moveListItem(items, index, direction))} onRemove={() => onChange(items.filter((_, itemIndex) => itemIndex !== index))} />
    </li>)}</ol> : null}
    <AdminButton className="justify-self-start" disabled={items.length >= 100} leadingIcon={<Plus aria-hidden="true" size={15} />} onClick={() => onChange([...items, { title: "", href: "" }])} size="sm" variant="secondary">Thêm mục</AdminButton>
  </div>;
}

function requestJson(url: string, method: "PATCH" | "POST", body: unknown) {
  return requestAdminJson(url, method, body, "Không thể lưu thay đổi. Vui lòng thử lại.");
}

type OfferingForm = ReturnType<typeof offeringToForm>;
type Update = <Field extends keyof OfferingForm>(field: Field, value: OfferingForm[Field]) => void;
type Restore = ReturnType<typeof useRevisionRestore>;
/** Những thứ các phần của trình sửa cùng cần: dữ liệu đang sửa, cách đổi và trạng thái khóa. */
type OfferingKit = { form: OfferingForm; update: Update; noun: string; locked: boolean; onUploadingChange: (pending: boolean) => void };

const publishFields = ["scheduledAt", "seoTitle", "seoDescription", "canonicalUrl", "seo"];
const openHeroFields = ["description", "items", "pricing"];

// Sửa được khi có quyền tạo/sửa; nội dung đang hiển thị hoặc hẹn giờ thì cần thêm quyền xuất bản.
function canEditOffering(can: (code: "offerings.publish" | "offerings.update" | "offerings.create") => boolean, offering: AdminOffering | undefined) {
  const canPublish = can("offerings.publish");
  const allowed = can(offering ? "offerings.update" : "offerings.create") && (canPublish || !["published", "scheduled"].includes(offering?.status ?? "draft"));
  return { canPublish, canEdit: allowed };
}

// Trợ lý SEO đọc chữ trong các thành phần đang hiển thị; mô tả cũ tiếp tục làm dự phòng cho bản cũ.
function offeringSeo(form: OfferingForm) {
  const seoText = [form.description, offeringBlockText(form.blocks)].filter(Boolean).join(" ");
  const seoContent = { blocks: [{ type: "paragraph", text: seoText }] };
  const seoInput = { title: form.title, seoTitle: form.seoTitle, seoDescription: form.seoDescription, excerpt: form.summary, slug: form.slug, hasCover: Boolean(form.coverMediaId), content: seoContent, focusKeyword: form.seo?.focusKeyword, relatedKeywords: form.seo?.relatedKeywords };
  const checks = seoChecks(seoInput);
  return { seoContent, checks, issues: seoPrepublishIssues(seoInput), passed: checks.filter((check) => check.ok).length };
}

// Những phần còn thiếu trước khi đăng (bấm để tới đúng chỗ).
function offeringMissing(form: OfferingForm, seoIssueCount: number) {
  return [
    !form.coverMediaId ? { id: "offering-content", label: "Ảnh bìa" } : null,
    !form.summary.trim() ? { id: "offering-content", label: "Tóm tắt" } : null,
    !form.blocks.some((block) => block.isEnabled) ? { id: "offering-content", label: "Nội dung trang" } : null,
    seoIssueCount ? { id: "seo-assistant", label: `SEO trên Google (còn ${seoIssueCount} việc)` } : null,
  ].filter((item): item is { id: string; label: string } => item !== null);
}

const catalogPath = (type: string) => offeringCatalogPaths[type as keyof typeof offeringCatalogPaths] ?? "";

/** Kiểm tra phản hồi lưu: đúng nội dung đang sửa và phiên bản tăng đúng một. */
function checkSavedOffering(result: { offering?: AdminOffering }, offering: AdminOffering | undefined, savedVersion: number | undefined) {
  const saved = result.offering;
  if (!saved || (offering && saved.id !== offering.id) || !Number.isSafeInteger(saved.draftVersion) || saved.draftVersion !== (savedVersion ?? 0) + 1) throw new Error("Phản hồi phiên bản nội dung không hợp lệ. Kiểm tra danh sách trước khi thử lại.");
  return saved;
}

function processingText(isSaving: boolean, restoring: boolean) {
  if (isSaving) return "Đang lưu nội dung. Các ô nhập tạm khóa cho tới khi lưu xong.";
  return restoring ? "Đang khôi phục phiên bản. Các ô nhập tạm khóa cho tới khi tải lại." : "Đang tải tệp lên. Các ô nhập tạm khóa cho tới khi tải xong.";
}

function saveStatusText({ isUploading, isSaving, needsBlocksMigration, hasUnsavedChanges, offering, offeringTypeLabel }: { isUploading: boolean; isSaving: boolean; needsBlocksMigration: boolean; hasUnsavedChanges: boolean; offering?: AdminOffering; offeringTypeLabel: string }) {
  if (isUploading) return "Đang tải ảnh nội dung…";
  if (isSaving) return "Đang lưu…";
  if (needsBlocksMigration) return "Nội dung cũ sẽ được chuyển thành thành phần khi lưu.";
  if (hasUnsavedChanges) return "Có thay đổi chưa lưu.";
  return offering ? `Đã lưu · ${contentStatusBadge[offering.status].label}` : `${offeringTypeLabel} mới chưa lưu.`;
}

// Phần đầu trang có thể là thành phần "Phần đầu trang" (cùng loại với trang chủ: kiểu bố cục, nhiều ảnh, nút bấm…) ở đầu danh sách thành phần.
function heroBlockFrom(form: OfferingForm) {
  return withOfferingHero(form.blocks, { title: form.title.trim() || "Tiêu đề", summary: nullableText(form.summary), coverMediaId: form.coverMediaId, content: { category: nullableText(form.category), bestFor: nullableText(form.bestFor), keyValue: nullableText(form.keyValue), appearance: form.appearance, pricing: form.pricing } });
}

// Mục lục bên trái: phần đầu trang rồi từng thành phần theo thứ tự.
function outlineItems(blocks: OfferingForm["blocks"], heroAsBlock: boolean) {
  return [
    { step: 1, label: heroAsBlock ? "Thông tin chung" : "Phần đầu trang", description: "Tên, tóm tắt, ảnh bìa", href: "#page-block--1" },
    ...blocks.map((block, index) => ({ step: index + 2, label: blockLabel(block.type), description: blockSummary(block), href: `#page-block-${index}` })),
  ];
}

// Bản xem trước cần dữ liệu hợp lệ; dữ liệu đang sửa dở chưa chuyển được thì không gửi.
function previewDocument(form: OfferingForm) {
  try { return { kind: "offering" as const, values: offeringFormToInput(form) }; } catch { return null; }
}

function SummaryField({ form, update }: { form: OfferingForm; update: Update }) {
  const length = form.summary.trim().length;
  return <div className={labelClassName} data-field="summary">
    <span className="admin-seo__label"><label htmlFor="offering-summary">Tóm tắt</label><span className={length > summaryLimit ? "admin-seo__count admin-seo__count--over" : "admin-seo__count"}>{length}/{summaryLimit} ký tự</span>{form.description.trim() && !form.summary.trim() ? <button className="admin-post-editor__link" onClick={() => update("summary", truncateAtWord(form.description, summaryLimit))} type="button">Lấy từ mô tả</button> : null}</span>
    <textarea className={inputClassName} id="offering-summary" onChange={(event) => update("summary", event.target.value)} placeholder="1–2 câu giới thiệu, hiện trên thẻ ở trang danh sách và khi chia sẻ Facebook/Zalo." rows={2} value={form.summary} />
  </div>;
}

// Phần đầu trang nằm trong trình dựng như mục số 1: tên, tóm tắt, ảnh bìa, nhãn nhóm, điểm nổi bật, thẻ.
function HeroDetail({ kit, heroAsBlock, onTitle, slug, onConvert }: { kit: OfferingKit; heroAsBlock: boolean; onTitle: (title: string) => void; slug: ReactNode; onConvert: () => void }) {
  const { form, update, noun, locked, onUploadingChange } = kit;
  return <>
    {heroAsBlock ? <p className="admin-help">Tên, tóm tắt và ảnh bìa dùng cho trang danh sách, thẻ chia sẻ mạng xã hội và SEO. Phần đầu trang hiển thị trên website được chỉnh ở thành phần <strong>Phần đầu trang</strong> ngay bên dưới (kiểu bố cục, nhiều ảnh trượt, ý nổi bật, nút bấm).</p> : null}
    <label className={labelClassName} data-field="title">Tên {noun}<input className={inputClassName} maxLength={220} onChange={(event) => onTitle(event.target.value)} placeholder={`Nhập tên ${noun}…`} value={form.title} /></label>
    <SummaryField form={form} update={update} />
    <div className="contents" data-field="image"><MediaPicker disabled={locked} preview social hint="Hiện trên thẻ ở trang danh sách, đầu trang chi tiết và khi chia sẻ Facebook/Zalo. Nên dùng ảnh ngang 1200×630." label="Ảnh bìa" onChange={value => update("coverMediaId", value)} onUploadingChange={onUploadingChange} value={form.coverMediaId} /></div>
    <label className={labelClassName} data-field="category">Nhãn nhóm<input className={inputClassName} maxLength={180} onChange={(event) => update("category", event.target.value)} placeholder="Ví dụ: Quản lý bán hàng (dòng nhỏ phía trên tên)" value={form.category} /></label>
    <div className={labelClassName} data-field="metrics"><span>Điểm nổi bật</span><AdminListEditor addLabel="Thêm điểm nổi bật" itemLabel="Điểm nổi bật" items={form.metrics} maxItems={50} onChange={(items) => update("metrics", items)} placeholder="Ví dụ: 500+ nhà hàng đang dùng" /></div>
    <div className={labelClassName} data-field="tags"><span>Thẻ</span><AdminListEditor addLabel="Thêm thẻ" itemLabel="Thẻ" items={form.tags} maxItems={50} onChange={(items) => update("tags", items)} placeholder="Ví dụ: F&B" /></div>
    <label className={labelClassName} data-field="bestFor">Phù hợp với<input className={inputClassName} maxLength={500} onChange={(event) => update("bestFor", event.target.value)} placeholder="Ví dụ: Nhà hàng 10–50 bàn (hiện trong phần đầu trang)" value={form.bestFor} /></label>
    <label className={labelClassName} data-field="keyValue">Giá trị nổi bật<input className={inputClassName} maxLength={500} onChange={(event) => update("keyValue", event.target.value)} placeholder="Một câu nêu lợi ích lớn nhất (hiện trong phần đầu trang)" value={form.keyValue} /></label>
    {slug}
    {heroAsBlock ? null : <div className="grid gap-2 border-t border-[var(--cms-border)] pt-3"><p className="admin-help">Phần đầu trang đang dùng kiểu cơ bản: một ảnh và nút bấm mặc định. Kiểu đầy đủ cho đổi bố cục, thêm nhiều ảnh trượt, ý nổi bật và nút bấm như Trang chủ.</p><AdminButton className="justify-self-start" disabled={locked} onClick={onConvert} size="sm" variant="secondary">Chuyển sang kiểu đầy đủ</AdminButton></div>}
  </>;
}

// Phần đầu trang và hai phần cố định cuối trang (Nội dung liên quan, Dải tư vấn) trong trình dựng.
function builderSections(kit: OfferingKit, heroAsBlock: boolean, heroDetail: ReactNode) {
  const { form, update, locked, onUploadingChange } = kit;
  const appearance = form.appearance;
  // Xóa/hiện lại (hidden) và khóa chỉnh sửa (locked) phần cố định; giữ nguyên nội dung và giao diện đã chọn.
  const toggleSection = (key: "related" | "consult", field: "hidden" | "locked" = "hidden") => update("appearance", { ...appearance, [key]: { ...defaultAppearance, ...appearance[key], [field]: appearance[key]?.[field] ? undefined : true } });
  const toggleHeroLock = () => { const hero = detailHeroLayoutSchema.parse(appearance.hero ?? {}); update("appearance", { ...appearance, hero: { ...hero, appearance: { ...defaultAppearance, ...hero.appearance, locked: hero.appearance?.locked ? undefined : true } } }); };
  const heroLayoutDetail = <DetailHeroLayoutFields disabled={locked} name="offering-hero-layout" onChange={hero => update("appearance", { ...appearance, hero })} onUploadingChange={onUploadingChange} value={appearance.hero} />;
  const relatedLayoutDetail = <>
    <AppearanceEditor disabled={locked} onChange={patch => update("appearance", { ...appearance, related: { ...defaultAppearance, ...appearance.related, ...patch } })} onUploadingChange={onUploadingChange} options={{ darkAllowed: true, height: true }} value={appearance.related} />
  </>;
  const consultLayoutDetail = <AppearanceEditor disabled={locked} onChange={patch => update("appearance", { ...appearance, consult: { ...defaultAppearance, ...appearance.consult, ...patch } })} onUploadingChange={onUploadingChange} options={{ darkAllowed: true, autoLabel: "Tối (mặc định)", height: true }} value={appearance.consult} />;
  const consultDetail = <p className="admin-help">Dải tư vấn cuối trang: nút nhận tư vấn và số hotline lấy từ Cài đặt › Thông tin website. Chỉnh giao diện ở tab Bố cục & giao diện.</p>;
  // Liên kết cuối trang: mục cố định cuối danh sách thành phần, hiện thành phần "Nội dung liên quan" phía dưới cùng.
  const relatedDetail = <>
    <p className="admin-help">Ví dụ: tài liệu, bảng giá, trang liên hệ. Để trống đường dẫn nếu chỉ muốn hiện chữ. Hiện ở cuối trang, sau các thành phần.</p>
    <OfferingLinksEditor items={form.items} onChange={(items) => update("items", items)} />
  </>;
  return {
    leads: [heroAsBlock ? { label: "Thông tin chung", detail: heroDetail } : { label: "Phần đầu trang", detail: heroDetail, layoutDetail: heroLayoutDetail, locked: appearance.hero?.appearance?.locked, onToggleLocked: toggleHeroLock }],
    tails: [{ label: "Nội dung liên quan", detail: relatedDetail, layoutDetail: relatedLayoutDetail, hidden: appearance.related?.hidden, onToggleHidden: () => toggleSection("related"), locked: appearance.related?.locked, onToggleLocked: () => toggleSection("related", "locked") }, { label: "Dải tư vấn", detail: consultDetail, layoutDetail: consultLayoutDetail, hidden: appearance.consult?.hidden, onToggleHidden: () => toggleSection("consult"), locked: appearance.consult?.locked, onToggleLocked: () => toggleSection("consult", "locked") }],
  };
}

function OfferingBuilder({ kit, offering, canEdit, processing, heroAsBlock, heroDetail, openBlock, onOpenBlock }: { kit: OfferingKit; offering?: AdminOffering; canEdit: boolean; processing: boolean; heroAsBlock: boolean; heroDetail: ReactNode; openBlock: number | null; onOpenBlock: (index: number | null) => void }) {
  const { form, update, onUploadingChange } = kit;
  return <CmsPageBuilder readOnly={!canEdit} documentId={offering?.id ?? null} document={previewDocument(form)} allowedTypes={offeringBlockTypes} blocks={form.blocks} disabled={processing} {...builderSections(kit, heroAsBlock, heroDetail)} onChange={(blocks) => update("blocks", blocks)} onOpenIndexChange={onOpenBlock} onUploadingChange={onUploadingChange} openIndex={openBlock} showGroupPicker />;
}

function SaveBar({ status, canEdit, isSaving, offering, submitText }: { status: Parameters<typeof saveStatusText>[0]; canEdit: boolean; isSaving: boolean; offering?: AdminOffering; submitText: string }) {
  return <AdminEditorActions><p className={status.hasUnsavedChanges ? "admin-help admin-text-warning" : "admin-help"} role="status">{saveStatusText(status)}</p><AdminButton disabled={isSaving || !canEdit} permission={offering ? "offerings.update" : "offerings.create"} title="Phím tắt: Ctrl+S" type="submit">{isSaving ? "Đang lưu…" : submitText}</AdminButton></AdminEditorActions>;
}

function SeoPanel({ kit, seo, offering, publicPath }: { kit: OfferingKit; seo: ReturnType<typeof offeringSeo>; offering?: AdminOffering; publicPath: string }) {
  const { form, update, locked, onUploadingChange } = kit;
  return <details className="admin-post-editor__panel" data-editor-view="publish" id="offering-seo" open>
    <summary><span><strong>Google &amp; chia sẻ mạng xã hội</strong><small>Để trống thì website tự lấy từ tên và tóm tắt.</small></span><AdminStatusBadge tone={seo.passed === seo.checks.length ? "success" : "warning"}>SEO {seo.passed}/{seo.checks.length} đạt</AdminStatusBadge></summary>
    <div className="admin-post-editor__panel-body">
      <SeoAssistant guideKind={form.type} content={seo.seoContent} excerpt={form.summary} focusKeyword={form.seo?.focusKeyword ?? ""} hasCover={Boolean(form.coverMediaId)} onFocusKeywordChange={focusKeyword => update("seo", { ...form.seo, focusKeyword: focusKeyword || undefined })} searchConsolePath={offering?.status === "published" ? `${catalogPath(offering.type)}/${offering.slug}` : undefined} relatedKeywords={form.seo?.relatedKeywords ?? []} onRelatedKeywordsChange={relatedKeywords => update("seo", { ...form.seo, relatedKeywords: relatedKeywords.length ? relatedKeywords : undefined })} onChange={(field, value) => update(field, value)} path={publicPath} seoDescription={form.seoDescription} seoTitle={form.seoTitle} slug={form.slug} title={form.title} />
      <ContentSeoEditor value={form.seo} onChange={seo => update("seo", seo)} title={form.seoTitle || form.title} description={form.seoDescription || form.summary} disabled={locked} onUploadingChange={onUploadingChange}>
        <label className={labelClassName}>Địa chỉ chính thức của nội dung<input className={inputClassName} onChange={(event) => update("canonicalUrl", event.target.value)} placeholder="Chỉ điền khi nội dung này được sao chép từ một địa chỉ khác" type="url" value={form.canonicalUrl} /></label>
      </ContentSeoEditor>
    </div>
  </details>;
}

function HistoryPanel({ offering, open, onToggle, savedVersion, disabled, restore }: { offering?: AdminOffering; open: boolean; onToggle: (open: boolean) => void; savedVersion?: number; disabled: boolean; restore: Restore }) {
  if (!offering) return null;
  return <details className="admin-post-editor__panel" data-editor-view="publish" onToggle={(event) => onToggle(event.currentTarget.open)}>
    <summary><span><strong>Lịch sử phiên bản</strong><small>Xem lại hoặc khôi phục bản đã lưu</small></span></summary>
    {open ? <div className="admin-post-editor__panel-body"><RevisionHistory target="offerings" id={offering.id} expectedVersion={savedVersion} disabled={disabled} onRestorePendingChange={restore.onPendingChange} onRestored={restore.onRestored} /></div> : null}
  </details>;
}

function SavedState({ offering, offeringTypeLabel }: { offering?: AdminOffering; offeringTypeLabel: string }) {
  if (!offering) return <p className="admin-help">{offeringTypeLabel} mới — chưa lưu.</p>;
  return <p className="admin-post-editor__state"><AdminStatusBadge tone={contentStatusBadge[offering.status].tone}>{contentStatusBadge[offering.status].label}</AdminStatusBadge>{offering.publishedAt ? <small className="admin-help">{offering.status === "published" || offering.status === "scheduled" ? "Đăng lúc" : "Từng đăng lúc"} {formatDisplayDateTime(offering.publishedAt)}</small> : null}</p>;
}

function PublishAside({ kit, offering, offeringType, offeringTypeLabel, hasUnsavedChanges, canPublish, missing, onJump }: { kit: OfferingKit; offering?: AdminOffering; offeringType?: PublicOfferingType; offeringTypeLabel: string; hasUnsavedChanges: boolean; canPublish: boolean; missing: Array<{ id: string; label: string }>; onJump: (id: string) => void }) {
  const { form, update, noun } = kit;
  const goingLive = form.status === "published" || form.status === "scheduled";
  return <aside aria-label={`Thiết lập ${noun}`} className="admin-post-editor__side" data-editor-view="publish">
    <section className="admin-content-section">
      <header className="admin-post-editor__card-head"><h3>Xuất bản</h3>{offering ? <PublishedPreviewLink contentType={offering.type} id={offering.id} kind="offering" slug={offering.slug} status={offering.status} /> : null}</header>
      {offering && hasUnsavedChanges ? <p className="admin-help">Xem trước hiển thị bản đã lưu — lưu trước để thấy thay đổi mới.</p> : null}
      <SavedState offering={offering} offeringTypeLabel={offeringTypeLabel} />
      <ContentStatusChoice canPublish={canPublish} noun={noun} onChange={(status) => update("status", status)} savedStatus={offering?.status} value={form.status} />
      {form.status === "scheduled" ? <label className={labelClassName}>Thời điểm đăng<AdminInput onChange={(event) => update("scheduledAt", event.target.value)} required type="datetime-local" value={form.scheduledAt} /></label> : null}
      {goingLive ? <PrepublishHints missing={missing} onJump={onJump} /> : null}
    </section>
    <section className="admin-content-section">
      <header><h3>Hiển thị</h3></header>
      {offeringType ? null : <label className={labelClassName}>Nhóm nội dung<select className={inputClassName} onChange={(event) => update("type", event.target.value as typeof form.type)} value={form.type}><option value="software">Phần mềm</option><option value="solution">Giải pháp</option></select></label>}
      <AdminCheckbox checked={form.isFeatured} onChange={(event) => update("isFeatured", event.target.checked)}>Đánh dấu nổi bật</AdminCheckbox>
      <AdminHintedField hint="Số nhỏ hiện trước." label="Thứ tự trong danh sách"><label className={labelClassName}>Thứ tự trong danh sách<input className={inputClassName} max={10_000} min={0} onChange={(event) => update("sortOrder", Number(event.target.value))} type="number" value={form.sortOrder} /></label></AdminHintedField>
    </section>
  </aside>;
}

export function OfferingEditor({ offering, offeringType, offeringTypeLabel, onSaved, onError, onDirtyChange }: {
  offering: AdminOffering | undefined;
  offeringType?: PublicOfferingType;
  offeringTypeLabel: string;
  onSaved: (offering: AdminOffering, created: boolean) => void;
  onError: (message: string) => void;
  onDirtyChange?: (isDirty: boolean) => void;
}) {
  const { can } = useAdminPermissions();
  const { canPublish, canEdit } = canEditOffering(can, offering);
  const noun = offeringTypeLabel.toLocaleLowerCase("vi");
  const [form, setForm] = useState(() => offeringToForm(offering, offeringType));
  const [openBlock, setOpenBlock] = useState<number | null>(-1);
  const [blocksMigrated, setBlocksMigrated] = useState(false);
  const [savedVersion, setSavedVersion] = useState(offering?.draftVersion);
  const saving = useRef(false);
  const restore = useRevisionRestore();
  const uploading = useRef(false);
  const [isUploading, setIsUploading] = useState(false);
  const handleUploadingChange = useCallback((pending: boolean) => {
    uploading.current = pending;
    setIsUploading(pending);
  }, []);
  const [isSaving, setIsSaving] = useState(false);
  const processing = isSaving || isUploading || restore.restoring;
  useNavigationGuard(processing && !restore.completing, () => onError("Đang xử lý nội dung. Vui lòng chờ trước khi rời màn hình."));
  const [editingSlug, setEditingSlug] = useState(false);
  const { view, setView, reveal, onInvalid } = useEditorViews();
  useEditPathRequest(() => { setView("content"); setEditingSlug(true); });
  const [historyOpen, setHistoryOpen] = useState(false);
  // Nội dung mới: slug tự theo tiêu đề cho tới khi người dùng tự sửa. Nội dung đã có giữ slug (đổi slug làm hỏng liên kết).
  const [slugTouched, setSlugTouched] = useState(Boolean(offering));
  const { isDirty, markSaved } = useUnsavedChanges(form);
  const needsBlocksMigration = Boolean(offering && offering.content.blocks === undefined && !blocksMigrated);
  const hasUnsavedChanges = isDirty || needsBlocksMigration;
  useEffect(() => onDirtyChange?.(hasUnsavedChanges), [hasUnsavedChanges, onDirtyChange]);
  const formRef = useRef<HTMLFormElement>(null);
  // Ctrl+S / ⌘+S lưu ngay, không phải cuộn xuống thanh lưu.
  useEffect(() => {
    function save(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") { event.preventDefault(); formRef.current?.requestSubmit(); }
    }
    window.addEventListener("keydown", save);
    return () => window.removeEventListener("keydown", save);
  }, []);

  const blocked = () => !canEdit || saving.current || restore.pending.current;
  function update<Field extends keyof typeof form>(field: Field, value: (typeof form)[Field]) {
    if (blocked()) return;
    setForm((current) => ({ ...current, [field]: value }));
  }
  function changeTitle(title: string) {
    if (blocked()) return;
    setForm((current) => ({ ...current, title, ...(slugTouched ? {} : { slug: toSlug(title, 80) }) }));
  }
  function jumpToBlock(index: number) {
    setOpenBlock(index);
    requestAnimationFrame(() => document.getElementById(`page-block-${index}`)?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }));
  }

  function showField([root, field, index]: string[]) {
    if (publishFields.includes(root)) { setView("publish"); return; }
    setView("content");
    const inContent = root === "content";
    if (inContent && field === "blocks" && index !== undefined) jumpToBlock(Number(index));
    else if (!(inContent && openHeroFields.includes(field))) setOpenBlock(-1);
    if (root === "slug") setEditingSlug(true);
  }

  // Kiểm tra trước khi gửi để chỉ đúng ô sai và mở chỗ đó, thay vì chờ máy chủ báo chung chung. Trả về false khi có lỗi.
  function checkBeforeSave() {
    if (!form.title.trim()) { setView("content"); setOpenBlock(-1); onError(`Nhập tên ${noun} ở phần đầu trang.`); return false; }
    const checked = adminOfferingInputSchema.safeParse(offeringFormToInput(form));
    if (!checked.success) { const problem = offeringInputProblem(checked.error.issues); showField(problem.path); onError(problem.message); return false; }
    return true;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (blocked() || uploading.current || !checkBeforeSave()) return;
    saving.current = true;
    setIsSaving(true);

    try {
      const payload = offeringFormToInput(form);
      const typeGuard = offeringType ? `?type=${offeringType}` : "";
      const result = await requestJson(offering ? `/api/v1/admin/offerings/${offering.id}${typeGuard}` : `/api/v1/admin/offerings${typeGuard}`, offering ? "PATCH" : "POST", offering ? { ...payload, expectedVersion: savedVersion } : payload) as { offering: AdminOffering };
      const saved = checkSavedOffering(result, offering, savedVersion);
      setSavedVersion(saved.draftVersion);
      markSaved();
      setBlocksMigrated(true);
      onSaved(saved, !offering);
    } catch (error: unknown) {
      onError(error instanceof Error ? error.message : `Không thể lưu ${noun}.`);
    } finally {
      saving.current = false;
      setIsSaving(false);
    }
  }

  const publicPath = `${catalogPath(form.type)}/${form.slug || "duong-dan"}`;
  const seo = offeringSeo(form);
  const kit: OfferingKit = { form, update, noun, locked: processing || !canEdit, onUploadingChange: handleUploadingChange };
  const heroAsBlock = form.blocks[0]?.type === "hero";
  const slugField = <AdminSlugField currentStatus={form.status} editing={editingSlug} fieldClassName={labelClassName} id="offering-slug" inputClassName={inputClassName} maxLength={180} onEditingChange={setEditingSlug} onValueChange={(slug) => { setSlugTouched(true); update("slug", slug); }} publicPath={publicPath} publishedLead={`${offeringTypeLabel} đang hiển thị`} savedStatus={offering?.status} sourceNoun="tên" sourceText={form.title} touched={slugTouched} value={form.slug} />;
  const heroDetail = <HeroDetail heroAsBlock={heroAsBlock} kit={kit} onConvert={() => update("blocks", heroBlockFrom(form))} onTitle={changeTitle} slug={slugField} />;

  // Bản đồ nội dung đi theo đúng thứ tự các phần khách hàng đọc trên trang chi tiết.
  return (
    <form className="admin-post-editor admin-post-editor--with-outline" data-view={view} onInvalidCapture={onInvalid} onSubmit={submit} ref={formRef}>
      {canEdit ? null : <div className="col-span-full"><AdminNotice tone="info">Bạn chỉ có quyền xem nội dung này. Nội dung đang hiển thị cần thêm quyền xuất bản để sửa.</AdminNotice></div>}
      {processing ? <div className="col-span-full"><AdminNotice tone="info">{processingText(isSaving, restore.restoring)}</AdminNotice></div> : null}
      <fieldset disabled={processing} className="contents">
      <AdminEditorViewTabs help="Chọn từng phần ở danh sách bên trái hoặc bấm trực tiếp trên trang xem trước để sửa." onChange={setView} view={view} />
      <AdminEditorOutline key={offeringType ?? form.type} label="Bố cục trang" onSelect={(index) => jumpToBlock(index - 1)} items={outlineItems(form.blocks, heroAsBlock)} />
      <div className="admin-post-editor__main">
        <section className="admin-content-section" data-editor-view="content" id="offering-content">
          {needsBlocksMigration ? <p className="admin-help">Nội dung hiện tại sẽ được lưu thành các thành phần trang ở lần lưu tiếp theo. Ảnh bìa sẽ dùng cho phần Tổng quan; bạn có thể chọn ảnh khác ngay trong thành phần đó.</p> : null}
          <OfferingBuilder canEdit={canEdit} heroAsBlock={heroAsBlock} heroDetail={heroDetail} kit={kit} offering={offering} onOpenBlock={setOpenBlock} openBlock={openBlock} processing={processing} />
        </section>
        <SeoPanel kit={kit} offering={offering} publicPath={publicPath} seo={seo} />
        <HistoryPanel disabled={hasUnsavedChanges || processing} offering={offering} onToggle={setHistoryOpen} open={historyOpen} restore={restore} savedVersion={savedVersion} />
      </div>

      <PublishAside canPublish={canPublish} hasUnsavedChanges={hasUnsavedChanges} kit={kit} missing={offeringMissing(form, seo.issues.length)} offering={offering} offeringType={offeringType} offeringTypeLabel={offeringTypeLabel} onJump={reveal} />

      <SaveBar canEdit={canEdit} isSaving={isSaving} offering={offering} status={{ isUploading, isSaving, needsBlocksMigration, hasUnsavedChanges, offering, offeringTypeLabel }} submitText={contentSubmitLabel(form.status, offering?.status, noun)} />
      </fieldset>
    </form>
  );
}

const emptyOfferingContent = () => ({ description: "", tags: [] as string[], bestFor: "", keyValue: "", metrics: [] as string[], features: [] as string[], benefits: [] as string[], faq: [] as FaqItem[], items: [] as LinkItem[], category: "", pricing: null as AdminOffering["content"]["pricing"], appearance: {} as AdminOffering["content"]["appearance"] });

// Phần nội dung (content) của biểu mẫu: liên kết cũ dạng chuỗi thành mục có đường dẫn trống.
function offeringContentForm(content: AdminOffering["content"] | undefined): ReturnType<typeof emptyOfferingContent> {
  if (!content) return emptyOfferingContent();
  return {
    description: content.description ?? "",
    tags: content.tags ?? [],
    bestFor: content.bestFor ?? "",
    keyValue: content.keyValue ?? "",
    metrics: content.metrics ?? [],
    features: content.features ?? [],
    benefits: content.benefits ?? [],
    faq: content.faq.map(([question, answer]): FaqItem => ({ question, answer })),
    items: content.items.map((item): LinkItem => typeof item === "string" ? { title: item, href: "" } : { title: item.title, href: item.href }),
    category: content.category ?? "",
    pricing: content.pricing ?? null,
    appearance: content.appearance ?? {},
  };
}

// Các trường ngoài phần nội dung; bản mới dùng nhóm nội dung đang mở (mặc định Phần mềm).
function offeringBaseForm(offering: AdminOffering | undefined, offeringType?: PublicOfferingType) {
  if (!offering) return { coverMediaId: null, type: offeringType ?? "software", title: "", slug: "", summary: "", blocks: [] as PageBlock[], icon: "", status: "draft" as AdminOffering["status"], sortOrder: 0, isFeatured: false, seoTitle: "", seoDescription: "", canonicalUrl: "", seo: {} as NonNullable<AdminOffering["seo"]> };
  return { coverMediaId: offering.coverMediaId ?? null, type: offering.type, title: offering.title ?? "", slug: offering.slug ?? "", summary: offering.summary ?? "", blocks: offeringBlocksFromLegacy(offering), icon: offering.icon ?? "", status: offering.status ?? "draft", sortOrder: offering.sortOrder ?? 0, isFeatured: offering.isFeatured ?? false, seoTitle: offering.seoTitle ?? "", seoDescription: offering.seoDescription ?? "", canonicalUrl: offering.canonicalUrl ?? "", seo: offering.seo ?? {} };
}

// Thứ tự trường giữ như trước (so thay đổi chưa lưu dựa trên toàn bộ biểu mẫu).
function offeringToForm(offering: AdminOffering | undefined, offeringType?: PublicOfferingType) {
  const base = offeringBaseForm(offering, offeringType);
  const content = offeringContentForm(offering?.content);
  return {
    coverMediaId: base.coverMediaId, type: base.type, title: base.title, slug: base.slug, summary: base.summary, blocks: base.blocks,
    description: content.description, tags: content.tags, bestFor: content.bestFor, keyValue: content.keyValue, metrics: content.metrics, features: content.features, benefits: content.benefits, faq: content.faq, items: content.items, category: content.category, pricing: content.pricing, appearance: content.appearance,
    icon: base.icon, status: base.status, scheduledAt: formatLocalDateTime(offering?.scheduledAt), sortOrder: base.sortOrder, isFeatured: base.isFeatured, seoTitle: base.seoTitle, seoDescription: base.seoDescription, canonicalUrl: base.canonicalUrl, seo: base.seo,
  };
}

function offeringFormToInput(form: ReturnType<typeof offeringToForm>): AdminOfferingInput {
  const pricingBlock = form.blocks.find((block): block is Extract<PageBlock, { type: "pricing" }> => block.type === "pricing" && block.isEnabled);
  return {
    coverMediaId: form.coverMediaId,
    type: form.type,
    title: form.title.trim(),
    slug: form.slug.trim(),
    summary: nullableText(form.summary),
    content: {
      description: form.description.trim(),
      tags: filledLines(form.tags),
      bestFor: nullableText(form.bestFor),
      keyValue: nullableText(form.keyValue),
      metrics: filledLines(form.metrics),
      features: filledLines(form.features),
      benefits: filledLines(form.benefits),
      faq: form.faq.map(({ question, answer }): [string, string] => [question.trim(), answer.trim()]).filter(([question, answer]) => Boolean(question && answer)),
      items: form.items.map(({ title, href }) => ({ title: title.trim(), href: href.trim() })).filter(({ title }) => Boolean(title)).map(({ title, href }) => href ? { title, href } : title),
      category: nullableText(form.category),
      pricing: pricingBlock?.data ?? null,
      appearance: form.appearance,
      blocks: form.blocks,
    },
    icon: nullableText(form.icon),
    status: form.status,
    scheduledAt: dateTimeOrNull(form.scheduledAt),
    sortOrder: form.sortOrder,
    isFeatured: form.isFeatured,
    seoTitle: nullableText(form.seoTitle),
    seoDescription: nullableText(form.seoDescription),
    canonicalUrl: nullableText(form.canonicalUrl),
    seo: form.seo,
  };
}
