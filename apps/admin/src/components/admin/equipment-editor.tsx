"use client";
import { BuilderLivePreview } from "./builder-live-preview";
import { CmsPageBuilder } from "./cms-page-builder";
import { AppearanceEditor, defaultAppearance } from "./block-appearance-fields";
import { detailHeroLayoutSchema } from "@iorder/shared/server/shared/appearance";
import { DetailHeroLayoutFields, HeroExtraImages } from "./ui/detail-hero-layout-fields";
import { AdminInput } from "./ui/admin-input";
import { ContentSeoEditor } from "./content-seo-editor";

import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { flushSync } from "react-dom";

import type { EquipmentGroupInput, EquipmentInput } from "@iorder/shared/server/equipment/equipment.contract";
import { equipmentAvailabilityLabels, equipmentAvailabilityValues, type EquipmentAvailability } from "@iorder/shared/server/equipment/equipment-availability";
import { seoChecks, seoPrepublishIssues } from "@iorder/shared/server/shared/seo";
import { adminApiError, readAdminJson, requestAdminJson } from "@/lib/admin-api";
import { parseSavedEntityId, parseSavedEntityVersion } from "@/lib/admin-detail-payload";
import { formatLocalDateTime } from "@/lib/local-date-time";
import { toSlug } from "@/lib/slug";
import { siteSlugProblem, slugForSite, type ContentSite } from "@/lib/site-slug";
import { branchSiteConfig, listBranchSites } from "@iorder/shared/server/shared/branch-site-paths";
import { equipmentPublicPath } from "@iorder/shared/server/shared/content-paths";

import { EquipmentSpecsEditor } from "./equipment-specs-editor";
import { equipmentPreviewValues, equipmentSaveProblem, specFieldInForm, specificationsForForm, specificationsForSave } from "./equipment-validation";
import { MediaPicker } from "./media-picker";
import { PublishedPreviewLink } from "./published-preview-link";
import { RevisionHistory } from "./revision-history";
import { AdminButton } from "./ui/admin-button";
import { AdminEditorActions } from "./ui/admin-editor-actions";
import { AdminHintedField } from "./ui/admin-help-tip";
import { AdminEditorSection } from "./ui/admin-editor-section";
import { AdminEditorViewTabs, useEditorViews } from "./ui/admin-editor-views";
import { useEditPathRequest } from "./ui/admin-detail-panel";
import { AdminNotice, AdminStatusBadge } from "./ui/admin-feedback";
import { AdminInlineCreate } from "./ui/admin-inline-create";
import { useAdminPermissions } from "./ui/admin-permissions";
import { ContentStatusChoice, PrepublishHints, contentStatusBadge, contentSubmitLabel } from "./ui/content-status-choice";
import { SeoAssistant } from "./ui/seo-assistant";
import { useNavigationGuard } from "./ui/use-navigation-guard";
import { useUnsavedChanges } from "./ui/use-unsaved-changes";
import { AdminSelect } from "./ui/admin-select";
import { AdminCheckbox } from "./ui/admin-checkbox";
import { AdminSlugField } from "./ui/admin-slug-field";

export type EquipmentGroup = EquipmentGroupInput & { id: string; version: number };
export type EquipmentItem = EquipmentInput & { id: string; groupName: string; coverUrl: string | null; coverAlt: string | null; version: number; updatedAt: Date };

const blankGroup: EquipmentGroupInput = { name: "", slug: "", description: null, coverMediaId: null, sortOrder: 0, isEnabled: true };
const priceFormatter = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 });
const noun = "thiết bị";
const editorTabs = [["content", "Thông tin thiết bị"], ["layout", "Bố cục trang"], ["publish", "Xuất bản & SEO"]] as const;
// Ô nằm ở tab Xuất bản & SEO, để báo lỗi thì mở đúng tab.
const publishFields = new Set(["scheduledAt", "sortOrder", "seoTitle", "seoDescription", "seo", "canonicalUrl"]);

function blankItem(groupId: string): EquipmentInput {
  return { groupId, name: "", slug: "", modelCode: null, brand: null, coverMediaId: null, priceVnd: 0, warrantyMonths: null, summary: null, specificationGroups: [], status: "draft", scheduledAt: null, sortOrder: 0, isFeatured: false, availability: "in_stock", seoTitle: null, seoDescription: null, canonicalUrl: null, seo: {}, blocks: [], pageLayout: null };
}

function itemToForm(item: EquipmentItem): EquipmentInput {
  return { groupId: item.groupId, name: item.name, slug: item.slug, modelCode: item.modelCode, brand: item.brand ?? null, coverMediaId: item.coverMediaId, priceVnd: item.priceVnd, warrantyMonths: item.warrantyMonths, summary: item.summary, specificationGroups: specificationsForForm(item.specificationGroups), status: item.status, scheduledAt: item.scheduledAt, sortOrder: item.sortOrder, isFeatured: item.isFeatured, availability: item.availability ?? "in_stock", seoTitle: item.seoTitle, seoDescription: item.seoDescription, canonicalUrl: item.canonicalUrl, seo: item.seo ?? {}, blocks: item.blocks ?? [], pageLayout: item.pageLayout ?? null };
}

// Gợi ý đường dẫn: tiền tố của từng website nhánh có sản phẩm (vd. ev- là sản phẩm của iOrder EV); tính lúc vẽ vì CMS tạo thêm nhánh được.
const branchSlugHint = () => listBranchSites().filter((branch) => branch.hasProducts).map((branch) => `bắt đầu bằng ${branch.slugPrefix} là sản phẩm của website ${branch.name}`).join("; ");

// site: website của thiết bị. Thiết bị mới tạo cho website nhánh (vd. iOrder EV) có đường dẫn tự sinh theo tên giữ tiền tố của nhánh (`ev-`)
// để thiết bị nằm dưới trang sản phẩm của nhánh (/ev/products).
type Layout = EquipmentInput["pageLayout"];
type LayoutSection = "specs" | "related" | "consult";
type Update = <Field extends keyof EquipmentInput>(field: Field, value: EquipmentInput[Field]) => void;
/** Những gì mọi thẻ của form cần: dữ liệu đang sửa, cách ghi, và đang khóa hay không. */
type EditorKit = { form: EquipmentInput; layout: Layout; update: Update; processing: boolean; canEdit: boolean; canPublish: boolean; onUploadingChange: (pending: boolean) => void };
type SeoState = ReturnType<typeof equipmentSeo>;

// Trạng thái ban đầu theo thiết bị đang mở (chưa có thì là thiết bị mới).
function editorStart(item?: EquipmentItem) {
  return { id: item?.id ?? null, version: item?.version, status: item?.status };
}

// Thiết bị mới của website nhánh giữ tiền tố đường dẫn của nhánh (vd. ev-).
function slugPrefixFor(item: EquipmentItem | undefined, site: ContentSite) {
  return !item && site !== "main" ? branchSiteConfig(site).slugPrefix : "";
}

function nameSlug(name: string, slugPrefix: string) {
  return slugPrefix && name.trim() ? `${slugPrefix}${toSlug(name, 80 - slugPrefix.length)}` : toSlug(name, 80);
}

// Sửa được khi có quyền tạo/sửa; nội dung đang hiển thị hoặc hẹn giờ thì cần thêm quyền xuất bản.
function canEditEquipment(can: (permission: "equipment.update" | "equipment.create") => boolean, id: string | null, canPublish: boolean, savedStatus: EquipmentInput["status"] | undefined) {
  if (!can(id ? "equipment.update" : "equipment.create")) return false;
  return canPublish || !["published", "scheduled"].includes(savedStatus ?? "draft");
}

// Ô bị lỗi nằm ở tab nào để mở đúng tab trước khi đưa con trỏ vào.
function viewOfField(field: string) {
  if (publishFields.has(field)) return "publish";
  return field === "pageLayout" ? "layout" : "content";
}

function equipmentSeo(form: EquipmentInput, summary: string) {
  const content = { blocks: [{ type: "paragraph", text: summary }] };
  const input = { title: form.name, seoTitle: form.seoTitle ?? "", seoDescription: form.seoDescription ?? "", excerpt: summary, slug: form.slug, hasCover: Boolean(form.coverMediaId), content, focusKeyword: form.seo?.focusKeyword };
  // Mô tả ngắn vừa là tóm tắt vừa là nội dung duy nhất đưa vào trợ lý SEO, nên mục "Nội dung ≥ 300 từ" chỉ đo lại chính nó
  // (luôn báo thiếu, trong khi trang thiết bị là phần đầu trang và bảng thông số, không phải bài dài). Bỏ mục này ở cả điểm số lẫn danh sách.
  const checks = seoChecks(input).filter((check) => check.id !== "length");
  return { content, checks, checkIds: checks.map((check) => check.id), issues: seoPrepublishIssues(input), passed: checks.filter((check) => check.ok).length };
}

// Việc còn thiếu trước khi đăng; bấm một việc thì cuộn tới đúng thẻ.
function missingForPublish(form: EquipmentInput, summary: string, seoIssues: number) {
  return [
    !form.coverMediaId ? { id: "equipment-images", label: "Ảnh bìa" } : null,
    !summary.trim() ? { id: "equipment-content", label: "Mô tả ngắn" } : null,
    !specificationsForSave(form.specificationGroups).some((group) => group.items.length) ? { id: "equipment-specs", label: "Thông số kỹ thuật" } : null,
    form.priceVnd === 0 ? { id: "equipment-sale", label: "Giá bán (đang là 0 ₫)" } : null,
    seoIssues ? { id: "seo-assistant", label: `SEO trên Google (còn ${seoIssues} việc)` } : null,
  ].filter((entry): entry is { id: string; label: string } => entry !== null);
}

const wholeNumber = (value: string) => Math.max(0, Math.trunc(Number(value) || 0));
const lockedHint = <p className="admin-help">Phần này đang khóa chỉnh sửa. Mở khóa ở tab Bố cục trang.</p>;

// Một thẻ của form chính; khóa theo phần tương ứng trong trình dựng.
function Lockable({ locked, children }: { locked: boolean; children: ReactNode }) {
  return <>{locked ? lockedHint : null}<fieldset className="admin-fieldset-lock admin-equipment-fields" disabled={locked}>{children}</fieldset></>;
}

// Các ô nhập chia theo việc người quản lý cần làm: nhận diện thiết bị, giá bán, mô tả, ảnh.
function IdentityFields({ kit, groups, onName, onCreateGroup }: { kit: EditorKit; groups: EquipmentGroup[]; onName: (name: string) => void; onCreateGroup: (name: string, slug: string) => Promise<void> }) {
  const { form, update } = kit;
  return <>
    <label className="admin-field" data-field="title">Tên thiết bị<input maxLength={220} className="admin-input" onChange={(event) => onName(event.target.value)} placeholder="Nhập tên thiết bị…" value={form.name} /></label>
    <div className="admin-form-grid admin-equipment-row">
      <div className="admin-field" data-field="category">Nhóm thiết bị<AdminSelect aria-label="Nhóm thiết bị" onChange={event => update("groupId", event.target.value)} required value={form.groupId}>{groups.length ? null : <option value="">Chưa có nhóm — tạo nhóm bên dưới</option>}{groups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}</AdminSelect><AdminInlineCreate disabled={kit.processing} hint={kit.canPublish ? undefined : "Nhóm mới ở trạng thái ẩn cho tới khi người có quyền xuất bản bật."} label="nhóm thiết bị" onCreate={onCreateGroup} permission="equipment.create" /></div>
      <AdminHintedField hint="Hiện trên trang thiết bị và khai cho Google. Để trống nếu chưa chắc: website sẽ không khai thương hiệu thay vì đoán." label="Thương hiệu"><label className="admin-field" data-field="brand">Thương hiệu<input className="admin-input" maxLength={80} onChange={event => update("brand", event.target.value || null)} placeholder="Ví dụ: Sunmi, Zywell, iOrder" value={form.brand ?? ""} /></label></AdminHintedField>
      <label className="admin-field" data-field="modelCode">Mã model<input className="admin-input" maxLength={80} onChange={event => update("modelCode", event.target.value || null)} placeholder="Ví dụ: SUNMI T2s" value={form.modelCode ?? ""} /></label>
    </div>
  </>;
}

function SaleFields({ kit }: { kit: EditorKit }) {
  const { form, update } = kit;
  return <div className="admin-form-grid admin-equipment-row">
    <label className="admin-field" data-field="priceVnd" id="equipment-price">Giá bán (VNĐ)<input className="admin-input" inputMode="numeric" max={Number.MAX_SAFE_INTEGER} min={0} onChange={event => update("priceVnd", wholeNumber(event.target.value))} type="number" value={form.priceVnd} /><small className="admin-help">{form.priceVnd > 0 ? `Hiện trên website: ${priceFormatter.format(form.priceVnd)}` : "Để 0 thì website ghi “Giá liên hệ”."}</small></label>
    <AdminHintedField hint="Website không hiện tình trạng hàng, chỉ khai cho Google kèm giá (thiết bị có giá). Giá trị này cũng ghi kèm liên hệ hỏi mua để nhân viên biết khách hỏi lúc hàng thế nào." label="Tình trạng hàng"><label className="admin-field" data-field="availability">Tình trạng hàng<AdminSelect onChange={event => update("availability", event.target.value as EquipmentAvailability)} value={form.availability ?? "in_stock"}>{equipmentAvailabilityValues.map(value => <option key={value} value={value}>{equipmentAvailabilityLabels[value]}</option>)}</AdminSelect></label></AdminHintedField>
    <label className="admin-field" data-field="warrantyMonths">Bảo hành (tháng)<input className="admin-input" max={1200} min={0} onChange={event => update("warrantyMonths", event.target.value.trim() === "" ? null : wholeNumber(event.target.value))} placeholder="Chưa xác nhận" type="number" value={form.warrantyMonths ?? ""} /><small className="admin-field__hint">Để trống khi chưa xác nhận: website không hiện dòng bảo hành.</small></label>
  </div>;
}

function ContentTab({ kit, identity, slugField, coverDisabled }: { kit: EditorKit; identity: ReactNode; slugField: ReactNode; coverDisabled: boolean }) {
  const { form, layout, update } = kit;
  const summary = form.summary ?? "";
  const heroLocked = Boolean(layout?.hero?.appearance?.locked);
  const setExtraImages = (extraMediaIds: string[]) => update("pageLayout", { ...layout, hero: { ...detailHeroLayoutSchema.parse(layout?.hero ?? {}), extraMediaIds } });
  return <>
    <AdminEditorSection id="equipment-content" step={1} title="Thông tin cơ bản">
      <Lockable locked={heroLocked}>{identity}<label className="admin-field" data-field="summary" htmlFor="equipment-summary">Mô tả ngắn<textarea className="admin-input" id="equipment-summary" maxLength={20_000} onChange={event => update("summary", event.target.value || null)} placeholder="Thiết bị dùng để làm gì, phù hợp với mô hình nào. Hiện trên thẻ ở trang danh sách và đầu trang chi tiết." rows={4} value={summary} /></label>{slugField}</Lockable>
    </AdminEditorSection>
    <AdminEditorSection description="Giá và bảo hành hiện trên website. Để giá 0 thì website ghi “Giá liên hệ”." id="equipment-sale" step={2} title="Giá bán & bảo hành">
      <Lockable locked={heroLocked}><SaleFields kit={kit} /></Lockable>
    </AdminEditorSection>
    <AdminEditorSection description="Ảnh bìa hiện ở danh sách và đầu trang chi tiết. Thêm ảnh khác để khách xem nhiều góc." id="equipment-images" step={3} title="Hình ảnh">
      <Lockable locked={heroLocked}><div data-field="image"><MediaPicker disabled={coverDisabled} social hint="Hiện trên thẻ ở trang danh sách và đầu trang chi tiết. Nên dùng ảnh nền trắng, thiết bị nằm giữa." label="Ảnh bìa" onChange={coverMediaId => update("coverMediaId", coverMediaId)} onUploadingChange={kit.onUploadingChange} preview value={form.coverMediaId} /></div><HeroExtraImages disabled={kit.processing || !kit.canEdit} ids={layout?.hero?.extraMediaIds ?? []} onChange={setExtraImages} onUploadingChange={kit.onUploadingChange} /></Lockable>
    </AdminEditorSection>
    <AdminEditorSection description="Chia theo nhóm, ví dụ Kết nối, Nguồn điện. Website hiện thành bảng theo từng nhóm." id="equipment-specs" step={4} title="Thông số kỹ thuật">
      <Lockable locked={Boolean(layout?.specs?.locked)}><EquipmentSpecsEditor onChange={specificationGroups => update("specificationGroups", specificationGroups)} value={form.specificationGroups} /></Lockable>
    </AdminEditorSection>
  </>;
}

/** Phần đầu, thông số, thiết bị khác, dải tư vấn trong trình dựng: ẩn/hiện, khóa và giao diện của từng phần cố định (lưu trong cột page_layout). */
function builderSections(kit: EditorKit, openContent: (anchorId: string) => void) {
  const { layout, update } = kit;
  const disabled = kit.processing || !kit.canEdit;
  const sections = { ...layout };
  const patch = (key: LayoutSection) => (change: Partial<NonNullable<NonNullable<Layout>[LayoutSection]>>) => update("pageLayout", { ...layout, [key]: { ...defaultAppearance, ...sections[key], ...change } });
  // Xóa/hiện lại (hidden) và khóa chỉnh sửa (locked) phần cố định; giữ nguyên nội dung và giao diện đã chọn.
  const toggle = (key: LayoutSection, field: "hidden" | "locked") => () => update("pageLayout", { ...layout, [key]: { ...defaultAppearance, ...sections[key], [field]: sections[key]?.[field] ? undefined : true } });
  const toggleHeroLock = () => { const hero = detailHeroLayoutSchema.parse(sections.hero ?? {}); update("pageLayout", { ...layout, hero: { ...hero, appearance: { ...defaultAppearance, ...hero.appearance, locked: hero.appearance?.locked ? undefined : true } } }); };
  const contentLink = (anchorId: string, what: string) => <div className="admin-equipment-content-link"><p className="admin-help">{what} sửa ở tab Thông tin thiết bị.</p><AdminButton onClick={() => openContent(anchorId)} size="sm" variant="secondary">Sửa nội dung</AdminButton></div>;
  const appearance = (key: LayoutSection, autoLabel?: string) => <AppearanceEditor disabled={disabled} onChange={patch(key)} onUploadingChange={kit.onUploadingChange} options={autoLabel ? { darkAllowed: true, autoLabel, height: true } : { darkAllowed: true, height: true }} value={sections[key]} />;
  const fixed = (key: LayoutSection, label: string, detail: ReactNode) => ({ label, detail, hidden: sections[key]?.hidden, onToggleHidden: toggle(key, "hidden"), locked: sections[key]?.locked, onToggleLocked: toggle(key, "locked") });
  return {
    leads: [
      { label: "Phần đầu trang", detail: <>{contentLink("equipment-content", "Tên, giá, mô tả và ảnh")}<DetailHeroLayoutFields disabled={disabled} extraImages={false} name="equipment-hero-layout" onChange={hero => update("pageLayout", { ...layout, hero })} onUploadingChange={kit.onUploadingChange} value={sections.hero} /></>, locked: sections.hero?.appearance?.locked, onToggleLocked: toggleHeroLock },
      fixed("specs", "Thông số kỹ thuật", <>{contentLink("equipment-specs", "Các thông số")}{appearance("specs")}</>),
    ],
    // "Thiết bị khác" và dải tư vấn cuối trang: nội dung tự lấy từ danh sách thiết bị và Cài đặt, nên chỉ chỉnh được nền, ảnh nền, khoảng cách.
    tails: [
      fixed("related", "Thiết bị khác", <><p className="admin-help">Tự hiện tối đa 4 thiết bị khác, ưu tiên cùng nhóm với thiết bị này.</p>{appearance("related")}</>),
      fixed("consult", "Dải tư vấn", <><p className="admin-help">Nút Liên hệ mua hàng mở biểu mẫu hỏi mua đúng thiết bị này; số hotline lấy từ Cài đặt › Thông tin website.</p>{appearance("consult", "Tối (mặc định)")}</>),
    ],
  };
}

function PublishPanels({ kit, seo, summary, publicPath, history }: { kit: EditorKit; seo: SeoState; summary: string; publicPath: string; history: ReactNode }) {
  const { form, update } = kit;
  return <>
    <details className="admin-post-editor__panel" open>
      <summary><span><strong>Google &amp; chia sẻ mạng xã hội</strong><small>Để trống thì website tự lấy từ tên và mô tả ngắn.</small></span><AdminStatusBadge tone={seo.passed === seo.checks.length ? "success" : "warning"}>SEO {seo.passed}/{seo.checks.length} đạt</AdminStatusBadge></summary>
      <div className="admin-post-editor__panel-body">
        <SeoAssistant checkIds={seo.checkIds} guideKind="equipment" content={seo.content} excerpt={summary} focusKeyword={form.seo?.focusKeyword ?? ""} hasCover={Boolean(form.coverMediaId)} onFocusKeywordChange={focusKeyword => update("seo", { ...form.seo, focusKeyword: focusKeyword || undefined })} onChange={(field, value) => update(field, value || null)} path={publicPath} seoDescription={form.seoDescription ?? ""} seoTitle={form.seoTitle ?? ""} slug={form.slug} title={form.name} />
        <ContentSeoEditor value={form.seo ?? {}} onChange={seo => update("seo", seo)} title={form.seoTitle || form.name} description={form.seoDescription || form.summary || ""} disabled={kit.processing || !kit.canEdit} onUploadingChange={kit.onUploadingChange}>
          <label className="admin-field">Địa chỉ chính thức của nội dung<input className="admin-input" onChange={event => update("canonicalUrl", event.target.value || null)} placeholder="Chỉ điền khi nội dung này được sao chép từ một địa chỉ khác" type="url" value={form.canonicalUrl ?? ""} /></label>
        </ContentSeoEditor>
      </div>
    </details>
    {history}
  </>;
}

function HistoryPanel({ id, open, onToggle, disabled, version }: { id: string | null; open: boolean; onToggle: (open: boolean) => void; disabled: boolean; version?: number }) {
  if (!id) return null;
  return <details className="admin-post-editor__panel" onToggle={(event) => onToggle(event.currentTarget.open)}>
    <summary><span><strong>Lịch sử phiên bản</strong><small>Xem lại hoặc khôi phục bản đã lưu</small></span></summary>
    {open ? <div className="admin-post-editor__panel-body"><RevisionHistory disabled={disabled} expectedVersion={version} id={id} target="equipment" /></div> : null}
  </details>;
}

function PublishSide({ kit, item, savedStatus, missing, onJump }: { kit: EditorKit; item?: EquipmentItem; savedStatus?: EquipmentInput["status"]; missing: Array<{ id: string; label: string }>; onJump: (target: string) => void }) {
  const { form, update } = kit;
  const goingLive = form.status === "published" || form.status === "scheduled";
  return <aside aria-label="Thiết lập thiết bị" className="admin-post-editor__side">
    <section className="admin-content-section">
      <header className="admin-post-editor__card-head"><h3>Xuất bản</h3>{item ? <PublishedPreviewLink kind="equipment" slug={item.slug} status={savedStatus} /> : null}</header>
      {savedStatus ? <p className="admin-post-editor__state"><AdminStatusBadge tone={contentStatusBadge[savedStatus].tone}>{contentStatusBadge[savedStatus].label}</AdminStatusBadge></p> : <p className="admin-help">Thiết bị mới — chưa lưu.</p>}
      <ContentStatusChoice canPublish={kit.canPublish} noun={noun} onChange={(status) => update("status", status)} savedStatus={savedStatus} value={form.status} />
      {form.status === "scheduled" ? <label className="admin-field" data-field="scheduledAt">Thời điểm đăng<AdminInput onChange={event => update("scheduledAt", event.target.value ? new Date(event.target.value) : null)} required type="datetime-local" value={formatLocalDateTime(form.scheduledAt)} /></label> : null}
      {goingLive ? <PrepublishHints missing={missing} onJump={onJump} /> : null}
    </section>
    <section className="admin-content-section">
      <header><h3>Hiển thị trên website</h3></header>
      <AdminCheckbox checked={form.isFeatured} onChange={event => update("isFeatured", event.target.checked)}>Đánh dấu nổi bật</AdminCheckbox>
      <AdminHintedField hint="Số nhỏ hiện trước." label="Thứ tự trong danh sách"><label className="admin-field" data-field="sortOrder">Thứ tự trong danh sách<input className="admin-input" max={10_000} min={0} onChange={event => update("sortOrder", Math.max(0, Number(event.target.value) || 0))} type="number" value={form.sortOrder} /></label></AdminHintedField>
    </section>
  </aside>;
}

function saveState(isDirty: boolean, savedStatus?: EquipmentInput["status"]) {
  if (isDirty) return "Có thay đổi chưa lưu.";
  return savedStatus ? `Đã lưu · ${contentStatusBadge[savedStatus].label}` : "Thiết bị mới chưa lưu.";
}

function submitText({ isUploading, isSaving, status, savedStatus }: { isUploading: boolean; isSaving: boolean; status: EquipmentInput["status"]; savedStatus?: EquipmentInput["status"] }) {
  if (isUploading) return "Đang tải ảnh…";
  return isSaving ? "Đang lưu..." : contentSubmitLabel(status, savedStatus, noun);
}

export function EquipmentEditor({ groups, item, onDirtyChange, onError, onSaved, site }: { groups: EquipmentGroup[]; item?: EquipmentItem; site: ContentSite; onDirtyChange?: (dirty: boolean) => void; onError: (message: string) => void; onSaved: (savedId: string, created: boolean, status: EquipmentInput["status"]) => void }) {
  const { can } = useAdminPermissions();
  const canPublish = can("equipment.publish");
  const start = editorStart(item);
  const [form, setForm] = useState<EquipmentInput>(() => item ? itemToForm(item) : blankItem(groups[0]?.id ?? ""));
  const slugPrefix = slugPrefixFor(item, site);
  const [id, setId] = useState<string | null>(start.id);
  const [version, setVersion] = useState<number | undefined>(start.version);
  const [savedStatus, setSavedStatus] = useState(start.status);
  const canEdit = canEditEquipment(can, id, canPublish, savedStatus);
  const [isSaving, setIsSaving] = useState(false);
  const saving = useRef(false);
  const uploading = useRef(false);
  const [isUploading, setIsUploading] = useState(false);
  const handleUploadingChange = useCallback((pending: boolean) => {
    uploading.current = pending;
    setIsUploading(pending);
  }, []);
  const processing = isSaving || isUploading;
  useNavigationGuard(processing, () => onError("Đang xử lý thiết bị. Vui lòng chờ trước khi rời trang."));
  const { isDirty, markSaved } = useUnsavedChanges(form);
  useEffect(() => onDirtyChange?.(isDirty), [isDirty, onDirtyChange]);
  const [editingSlug, setEditingSlug] = useState(false);
  // Mặc định là form nhập liệu, bên phải là trang xem trước; trình dựng (ẩn/hiện, giao diện từng phần, thêm thành phần) và đăng bài mở ở tab riêng.
  const { view, setView } = useEditorViews();
  useEditPathRequest(() => { setView("content"); setEditingSlug(true); });
  const [slugTouched, setSlugTouched] = useState(Boolean(item));
  const [historyOpen, setHistoryOpen] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  // Phần đang chọn (-1 đầu trang, -2 thông số, -11 trở xuống là phần cuối trang, từ 0 là thành phần thêm), dùng chung cho xem trước và trình dựng.
  const [section, setSection] = useState<number | null>(null);
  // Ctrl+S / ⌘+S lưu ngay, không phải cuộn xuống thanh lưu.
  useEffect(() => {
    function save(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") { event.preventDefault(); formRef.current?.requestSubmit(); }
    }
    window.addEventListener("keydown", save);
    return () => window.removeEventListener("keydown", save);
  }, []);

  function update<Field extends keyof EquipmentInput>(field: Field, value: EquipmentInput[Field]) {
    if (!canEdit || saving.current) return;
    setForm((current) => ({ ...current, [field]: value }));
  }
  function changeName(name: string) {
    if (!canEdit || saving.current) return;
    setForm((current) => ({ ...current, name, ...(slugTouched ? {} : { slug: nameSlug(name, slugPrefix) }) }));
  }

  // Nhóm vừa tạo ngay trong form: hiện luôn trong danh sách và được chọn sẵn.
  const [createdGroups, setCreatedGroups] = useState<EquipmentGroup[]>([]);
  const allGroups = [...groups, ...createdGroups.filter((group) => !groups.some((existing) => existing.id === group.id))];
  async function createGroup(name: string, slug: string) {
    // Nhóm tạo nhanh thuộc cùng website với thiết bị: danh mục của nhánh có tiền tố của nhánh (vd. ev-), nhóm website chính thì không.
    const siteSlug = slugForSite(slug, site);
    const values: EquipmentGroupInput = { ...blankGroup, name, slug: siteSlug, isEnabled: canPublish };
    const payload = await requestAdminJson("/api/v1/admin/equipment", "POST", { kind: "groups", id: null, values }, "Không thể tạo nhóm thiết bị.");
    const groupId = parseSavedEntityId(payload, undefined);
    setCreatedGroups((current) => [...current, { id: groupId, version: 0, ...values }]);
    setForm((current) => ({ ...current, groupId }));
  }

  // Kiểm tra trước khi gửi: ở tab Bố cục các ô nhập không có trên màn hình nên trình duyệt không tự nhắc được. Trả về true khi được gửi.
  function checkBeforeSave(values: EquipmentInput) {
    const siteProblem = siteSlugProblem(values.slug, site, "Sản phẩm");
    if (siteProblem) { onError(siteProblem); return false; }
    const problem = equipmentSaveProblem(values);
    if (!problem) return true;
    onError(problem.message);
    if (problem.field) {
      const field = specFieldInForm(form.specificationGroups, problem.field);
      flushSync(() => setView(viewOfField(field)));
      formRef.current?.querySelector<HTMLElement>(`[data-field="${field}"] :is(input, textarea, select)`)?.focus();
    }
    return false;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit || saving.current || uploading.current) return;
    const values = { ...form, specificationGroups: specificationsForSave(form.specificationGroups) };
    if (!checkBeforeSave(values)) return;
    saving.current = true;
    setIsSaving(true);
    try {
      const response = await fetch("/api/v1/admin/equipment", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "items", id, values, ...(id ? { expectedVersion: version } : {}) }) });
      const payload = await readAdminJson(response);
      if (!response.ok) throw new Error(adminApiError(payload, "Không thể lưu thiết bị.").message);
      const savedId = parseSavedEntityId(payload, id ?? undefined);
      setVersion(parseSavedEntityVersion(payload, id ? (version ?? NaN) + 1 : 1));
      setId(savedId);
      setSavedStatus(values.status);
      const saved = { ...values, specificationGroups: specificationsForForm(values.specificationGroups) };
      setForm(saved);
      markSaved(saved);
      onSaved(savedId, !id, values.status);
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Không kết nối được máy chủ.");
    } finally {
      saving.current = false;
      setIsSaving(false);
    }
  }

  const summary = form.summary ?? "";
  const publicPath = equipmentPublicPath(form.slug || `${slugPrefix}duong-dan`);
  // Nội dung chỉ nhập ở một chỗ là tab Thông tin thiết bị; tab Bố cục trang chỉ chỉnh giao diện.
  function openContent(anchorId: string) {
    flushSync(() => setView("content"));
    document.getElementById(anchorId)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  // Đang ở trình dựng mà bấm đúng vào chữ, giá, ảnh hay dòng thông số trên trang xem trước thì sang ô nhập tương ứng.
  function pickInBuilder(index: number, item?: string, field?: string) {
    if (!field || (index !== -1 && index !== -2)) return;
    flushSync(() => setView("content"));
    pickInPreview(index, item, field);
  }
  // Bấm trên trang xem trước thì tới đúng ô trên form. Thành phần thêm và hai dải cuối trang chỉ sửa được trong trình dựng.
  function pickInPreview(index: number, _item?: string, field?: string) {
    setSection(index);
    if (index >= 0 || index <= -11) { setView("layout"); return; }
    const target = (field ? formRef.current?.querySelector<HTMLElement>(`[data-field="${CSS.escape(specFieldInForm(form.specificationGroups, field))}"]`) : null) ?? document.getElementById(index === -2 ? "equipment-specs" : "equipment-content");
    if (!target) return;
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    target.querySelector<HTMLElement>("input:not([type=checkbox]):not([type=file]), textarea, select, button:not([aria-label^='Giải thích'])")?.focus({ preventScroll: true });
    target.classList.remove("admin-field-flash");
    void target.offsetWidth;
    target.classList.add("admin-field-flash");
    window.setTimeout(() => target.classList.remove("admin-field-flash"), 1400);
  }
  const seo = equipmentSeo(form, summary);
  const kit: EditorKit = { form, layout: form.pageLayout, update, processing, canEdit, canPublish, onUploadingChange: handleUploadingChange };
  const slugHint = branchSlugHint();
  const content = view === "content";
  const slugField = <AdminSlugField currentStatus={form.status} editing={editingSlug} id="equipment-slug" maxLength={180} onEditingChange={setEditingSlug} onValueChange={(slug) => { setSlugTouched(true); update("slug", slug); }} pathHint={`Địa chỉ không dấu trên website${slugHint ? ` (${slugHint})` : ""}: `} publicPath={publicPath} publishedLead="Thiết bị đang hiển thị" savedStatus={savedStatus} sourceNoun="tên" sourceText={form.name} touched={slugTouched} value={form.slug} />;

  return (
    <form className={content ? "admin-post-editor admin-post-editor--split" : "admin-post-editor"} data-view={view} onSubmit={submit} ref={formRef}>
      {canEdit ? null : <div className="col-span-full"><AdminNotice tone="info">Bạn chỉ có quyền xem nội dung này. Nội dung đang hiển thị cần thêm quyền xuất bản để sửa.</AdminNotice></div>}
      <fieldset disabled={processing} className="contents">
      <AdminEditorViewTabs onChange={setView} tabs={editorTabs} view={view} />
      <div className="admin-post-editor__main" onFocusCapture={content ? event => setSection((event.target as HTMLElement).closest("#equipment-specs") ? -2 : -1) : undefined}>
        {content ? <ContentTab coverDisabled={isSaving} identity={<IdentityFields groups={allGroups} kit={kit} onCreateGroup={createGroup} onName={changeName} />} kit={kit} slugField={slugField} /> : null}
        {view === "layout" ? <section className="admin-content-section">
          <p className="admin-help">Chỉnh cách trang hiển thị: ẩn/hiện từng phần, màu nền, khoảng cách, thêm thành phần. Tên, giá, ảnh và thông số sửa ở tab Thông tin thiết bị.</p>
          <CmsPageBuilder onPick={pickInBuilder} openIndex={section} onOpenIndexChange={setSection} {...builderSections(kit, openContent)} readOnly={!canEdit} documentId={id} document={{ kind: "equipment", values: equipmentPreviewValues(form) }} blocks={form.blocks ?? []} onChange={blocks => update("blocks", blocks)} disabled={processing} onUploadingChange={handleUploadingChange} showGroupPicker />
        </section> : null}
        {view === "publish" ? <PublishPanels history={<HistoryPanel disabled={isDirty || processing} id={id} onToggle={setHistoryOpen} open={historyOpen} version={version} />} kit={kit} publicPath={publicPath} seo={seo} summary={summary} /> : null}
      </div>

      {view === "publish" ? <PublishSide item={item} kit={kit} missing={missingForPublish(form, summary, seo.issues.length)} onJump={target => { if (target.startsWith("equipment-")) openContent(target); }} savedStatus={savedStatus} /> : null}

      <AdminEditorActions><p className={isDirty ? "admin-help admin-text-warning" : "admin-help"} role="status">{saveState(isDirty, savedStatus)}</p><AdminButton disabled={processing} permission={id ? "equipment.update" : "equipment.create"} title="Phím tắt: Ctrl+S" type="submit">{submitText({ isUploading, isSaving, status: form.status, savedStatus })}</AdminButton></AdminEditorActions>
      </fieldset>
      {content ? <div className="admin-post-editor__preview"><BuilderLivePreview document={{ kind: "equipment", values: equipmentPreviewValues(form) }} documentId={id} onSelect={pickInPreview} selectedIndex={section} /></div> : null}
    </form>
  );
}
