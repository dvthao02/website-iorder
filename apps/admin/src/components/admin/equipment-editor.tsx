"use client";
import { BuilderLivePreview } from "./builder-live-preview";
import { CmsPageBuilder } from "./cms-page-builder";
import { AppearanceEditor, defaultAppearance } from "./block-appearance-fields";
import { detailHeroLayoutSchema } from "@iorder/shared/server/shared/appearance";
import { DetailHeroLayoutFields, HeroExtraImages } from "./ui/detail-hero-layout-fields";
import { AdminInput } from "./ui/admin-input";
import { ContentSeoEditor } from "./content-seo-editor";

import { Plus } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";

import type { EquipmentGroupInput, EquipmentInput } from "@iorder/shared/server/equipment/equipment.contract";
import { equipmentAvailabilityLabels, equipmentAvailabilityValues, type EquipmentAvailability } from "@iorder/shared/server/equipment/equipment-availability";
import { seoChecks, seoPrepublishIssues } from "@iorder/shared/server/shared/seo";
import { adminApiError, readAdminJson, requestAdminJson } from "@/lib/admin-api";
import { parseSavedEntityId, parseSavedEntityVersion } from "@/lib/admin-detail-payload";
import { formatLocalDateTime } from "@/lib/local-date-time";
import { toSlug } from "@/lib/slug";

import { dropBlankSpecifications, equipmentSaveProblem } from "./equipment-validation";
import { MediaPicker } from "./media-picker";
import { PublishedPreviewLink } from "./published-preview-link";
import { RevisionHistory } from "./revision-history";
import { AdminButton } from "./ui/admin-button";
import { AdminEditorActions } from "./ui/admin-editor-actions";
import { AdminHintedField } from "./ui/admin-help-tip";
import { AdminEditorSection } from "./ui/admin-editor-section";
import { useEditPathRequest } from "./ui/admin-detail-panel";
import { AdminNotice, AdminStatusBadge } from "./ui/admin-feedback";
import { AdminInlineCreate } from "./ui/admin-inline-create";
import { AdminListRowControls, moveListItem } from "./ui/admin-list-editor";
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
type SpecificationGroup = EquipmentInput["specificationGroups"][number];

const blankGroup: EquipmentGroupInput = { name: "", slug: "", description: null, coverMediaId: null, sortOrder: 0, isEnabled: true };
const priceFormatter = new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 });
const noun = "thiết bị";

function blankItem(groupId: string): EquipmentInput {
  return { groupId, name: "", slug: "", modelCode: null, brand: null, coverMediaId: null, priceVnd: 0, warrantyMonths: 12, summary: null, specificationGroups: [], status: "draft", scheduledAt: null, sortOrder: 0, isFeatured: false, availability: "in_stock", seoTitle: null, seoDescription: null, canonicalUrl: null, seo: {}, blocks: [], pageLayout: null };
}

function itemToForm(item: EquipmentItem): EquipmentInput {
  return { groupId: item.groupId, name: item.name, slug: item.slug, modelCode: item.modelCode, brand: item.brand ?? null, coverMediaId: item.coverMediaId, priceVnd: item.priceVnd, warrantyMonths: item.warrantyMonths, summary: item.summary, specificationGroups: item.specificationGroups, status: item.status, scheduledAt: item.scheduledAt, sortOrder: item.sortOrder, isFeatured: item.isFeatured, availability: item.availability ?? "in_stock", seoTitle: item.seoTitle, seoDescription: item.seoDescription, canonicalUrl: item.canonicalUrl, seo: item.seo ?? {}, blocks: item.blocks ?? [], pageLayout: item.pageLayout ?? null };
}

// Thông số theo nhóm (ví dụ "Kết nối" → "Cổng USB: 2 cổng"); website hiện thành bảng theo từng nhóm.
function SpecificationGroupsEditor({ value, onChange }: { value: SpecificationGroup[]; onChange: (next: SpecificationGroup[]) => void }) {
  function updateGroup(index: number, group: SpecificationGroup) { onChange(value.map((entry, entryIndex) => entryIndex === index ? group : entry)); }
  return <div className="admin-list-editor">
    {value.map((group, groupIndex) => <fieldset className="admin-spec-group" data-field={`specGroup:${groupIndex}`} key={groupIndex}>
      <legend className="sr-only">Nhóm thông số {groupIndex + 1}</legend>
      <div className="admin-spec-group__head">
        <input aria-label={`Tên nhóm thông số ${groupIndex + 1}`} className="admin-input admin-spec-group__title" maxLength={180} onChange={event => updateGroup(groupIndex, { ...group, title: event.target.value })} placeholder="Tên nhóm, ví dụ: Kết nối" required value={group.title} />
        <AdminListRowControls index={groupIndex} label={`nhóm thông số ${groupIndex + 1}`} length={value.length} onMove={direction => onChange(moveListItem(value, groupIndex, direction))} onRemove={() => onChange(value.filter((_, entryIndex) => entryIndex !== groupIndex))} />
      </div>
      {group.items.length ? <ol className="admin-list-editor__rows">{group.items.map((item, itemIndex) => <li className="admin-list-editor__row" data-field={`spec:${groupIndex}:${itemIndex}`} key={itemIndex}>
        <span aria-hidden="true" className="admin-list-editor__index">{itemIndex + 1}</span>
        <span className="admin-spec-group__pair">
          <input aria-label={`Tên thông số ${itemIndex + 1} của nhóm ${groupIndex + 1}`} className="admin-input" maxLength={180} onChange={event => updateGroup(groupIndex, { ...group, items: group.items.map((entry, entryIndex) => entryIndex === itemIndex ? { ...entry, label: event.target.value } : entry) })} placeholder="Tên thông số" required value={item.label} />
          <input aria-label={`Giá trị thông số ${itemIndex + 1} của nhóm ${groupIndex + 1}`} className="admin-input" maxLength={2000} onChange={event => updateGroup(groupIndex, { ...group, items: group.items.map((entry, entryIndex) => entryIndex === itemIndex ? { ...entry, value: event.target.value } : entry) })} placeholder="Giá trị" required value={item.value} />
        </span>
        <AdminListRowControls index={itemIndex} label={`thông số ${itemIndex + 1}`} length={group.items.length} onMove={direction => updateGroup(groupIndex, { ...group, items: moveListItem(group.items, itemIndex, direction) })} onRemove={() => updateGroup(groupIndex, { ...group, items: group.items.filter((_, entryIndex) => entryIndex !== itemIndex) })} />
      </li>)}</ol> : <p className="admin-help">Nhóm chưa có thông số.</p>}
      <AdminButton className="justify-self-start" disabled={group.items.length >= 100} leadingIcon={<Plus aria-hidden="true" size={15} />} onClick={() => updateGroup(groupIndex, { ...group, items: [...group.items, { label: "", value: "" }] })} size="sm" variant="ghost">Thêm thông số</AdminButton>
    </fieldset>)}
    <AdminButton className="justify-self-start" disabled={value.length >= 50} leadingIcon={<Plus aria-hidden="true" size={15} />} onClick={() => onChange([...value, { title: "", items: [{ label: "", value: "" }] }])} size="sm" variant="secondary">Thêm nhóm thông số</AdminButton>
  </div>;
}

export function EquipmentEditor({ groups, item, onDirtyChange, onError, onSaved }: { groups: EquipmentGroup[]; item?: EquipmentItem; onDirtyChange?: (dirty: boolean) => void; onError: (message: string) => void; onSaved: (savedId: string, created: boolean, status: EquipmentInput["status"]) => void }) {
  const { can } = useAdminPermissions();
  const canPublish = can("equipment.publish");
  const [form, setForm] = useState<EquipmentInput>(() => item ? itemToForm(item) : blankItem(groups[0]?.id ?? ""));
  const [id, setId] = useState<string | null>(item?.id ?? null);
  const [version, setVersion] = useState<number | undefined>(item?.version);
  const [savedStatus, setSavedStatus] = useState(item?.status);
  const canEdit = can(id ? "equipment.update" : "equipment.create") && (canPublish || !["published", "scheduled"].includes(savedStatus ?? "draft"));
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
  // Mặc định là form nhập liệu, bên phải là trang xem trước; trình dựng (ẩn/hiện, giao diện từng phần, thêm thành phần) mở ở tab riêng.
  const [view, setView] = useState<"form" | "layout">("form");
  useEditPathRequest(() => { setView("form"); setEditingSlug(true); });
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
    setForm((current) => ({ ...current, name, ...(slugTouched ? {} : { slug: toSlug(name, 80) }) }));
  }

  // Nhóm vừa tạo ngay trong form: hiện luôn trong danh sách và được chọn sẵn.
  const [createdGroups, setCreatedGroups] = useState<EquipmentGroup[]>([]);
  const allGroups = [...groups, ...createdGroups.filter((group) => !groups.some((existing) => existing.id === group.id))];
  async function createGroup(name: string, slug: string) {
    const values: EquipmentGroupInput = { ...blankGroup, name, slug, isEnabled: canPublish };
    const payload = await requestAdminJson("/api/v1/admin/equipment", "POST", { kind: "groups", id: null, values }, "Không thể tạo nhóm thiết bị.");
    const groupId = parseSavedEntityId(payload, undefined);
    setCreatedGroups((current) => [...current, { id: groupId, version: 0, ...values }]);
    setForm((current) => ({ ...current, groupId }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canEdit || saving.current || uploading.current) return;
    const values = { ...form, specificationGroups: dropBlankSpecifications(form.specificationGroups) };
    // Kiểm tra trước khi gửi: ở tab Bố cục các ô nhập không có trên màn hình nên trình duyệt không tự nhắc được.
    const problem = equipmentSaveProblem(values);
    if (problem) {
      onError(problem.message);
      if (problem.field) {
        setView("form");
        requestAnimationFrame(() => formRef.current?.querySelector<HTMLElement>(`[data-field="${problem.field}"] :is(input, textarea, select)`)?.focus());
      }
      return;
    }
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
      setForm(values);
      markSaved(values);
      onSaved(savedId, !id, values.status);
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Không kết nối được máy chủ.");
    } finally {
      saving.current = false;
      setIsSaving(false);
    }
  }

  const summary = form.summary ?? "";
  const publicPath = `/equipment/${form.slug || "duong-dan"}`;
  // Bấm trên trang xem trước thì tới đúng ô trên form. Thành phần thêm và hai dải cuối trang chỉ sửa được trong trình dựng.
  function pickInPreview(index: number, _item?: string, field?: string) {
    setSection(index);
    if (index >= 0 || index <= -11) { setView("layout"); return; }
    const target = (field ? formRef.current?.querySelector<HTMLElement>(`[data-field="${CSS.escape(field)}"]`) : null) ?? document.getElementById(index === -2 ? "equipment-specs" : "equipment-content");
    if (!target) return;
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    target.querySelector<HTMLElement>("input:not([type=checkbox]):not([type=file]), textarea, select, button:not([aria-label^='Giải thích'])")?.focus({ preventScroll: true });
    target.classList.remove("admin-field-flash");
    void target.offsetWidth;
    target.classList.add("admin-field-flash");
    window.setTimeout(() => target.classList.remove("admin-field-flash"), 1400);
  }
  const seoContent = { blocks: [{ type: "paragraph", text: summary }] };
  const seoInput = { title: form.name, seoTitle: form.seoTitle ?? "", seoDescription: form.seoDescription ?? "", excerpt: summary, slug: form.slug, hasCover: Boolean(form.coverMediaId), content: seoContent, focusKeyword: form.seo?.focusKeyword };
  // Mô tả ngắn vừa là tóm tắt vừa là nội dung duy nhất đưa vào trợ lý SEO, nên mục "Nội dung ≥ 300 từ" chỉ đo lại chính nó
  // (luôn báo thiếu, trong khi trang thiết bị là phần đầu trang và bảng thông số, không phải bài dài). Bỏ mục này ở cả điểm số lẫn danh sách.
  const checks = seoChecks(seoInput).filter((check) => check.id !== "length");
  const seoCheckIds = checks.map((check) => check.id);
  const seoIssues = seoPrepublishIssues(seoInput);
  const seoPassed = checks.filter((check) => check.ok).length;
  const goingLive = form.status === "published" || form.status === "scheduled";
  // Bấm một việc còn thiếu thì cuộn tới đúng thẻ; ở tab Bố cục chỉ có một khung nên cùng trỏ tới đó.
  const anchor = (id: string) => view === "form" ? id : "equipment-content";
  const missing = [
    !form.coverMediaId ? { id: anchor("equipment-images"), label: "Ảnh bìa" } : null,
    !summary.trim() ? { id: anchor("equipment-content"), label: "Mô tả ngắn" } : null,
    !form.specificationGroups.some((group) => group.items.length) ? { id: anchor("equipment-specs"), label: "Thông số kỹ thuật" } : null,
    form.priceVnd === 0 ? { id: anchor("equipment-sale"), label: "Giá bán (đang là 0 ₫)" } : null,
    seoIssues.length ? { id: "seo-assistant", label: `SEO trên Google (còn ${seoIssues.length} việc)` } : null,
  ].filter((entry): entry is { id: string; label: string } => entry !== null);

  // Các ô nhập chia theo việc người quản lý cần làm: nhận diện thiết bị, giá bán, mô tả, ảnh. Dùng cho form chính và cho mục 1 của trình dựng.
  const identityFields = <>
    <label className="admin-field" data-field="title">Tên thiết bị<input maxLength={220} className="admin-input" onChange={(event) => changeName(event.target.value)} placeholder="Nhập tên thiết bị…" value={form.name} /></label>
    <div className="admin-form-grid admin-equipment-row">
      <div className="admin-field" data-field="category">Nhóm thiết bị<AdminSelect aria-label="Nhóm thiết bị" onChange={event => update("groupId", event.target.value)} required value={form.groupId}>{allGroups.length ? null : <option value="">Chưa có nhóm — tạo nhóm bên dưới</option>}{allGroups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}</AdminSelect><AdminInlineCreate disabled={processing} hint={canPublish ? undefined : "Nhóm mới ở trạng thái ẩn cho tới khi người có quyền xuất bản bật."} label="nhóm thiết bị" onCreate={createGroup} permission="equipment.create" /></div>
      <AdminHintedField hint="Hiện trên trang thiết bị và khai cho Google. Để trống nếu chưa chắc: website sẽ không khai thương hiệu thay vì đoán." label="Thương hiệu"><label className="admin-field" data-field="brand">Thương hiệu<input className="admin-input" maxLength={80} onChange={event => update("brand", event.target.value || null)} placeholder="Ví dụ: Sunmi, Zywell, iOrder" value={form.brand ?? ""} /></label></AdminHintedField>
      <label className="admin-field" data-field="modelCode">Mã model<input className="admin-input" maxLength={80} onChange={event => update("modelCode", event.target.value || null)} placeholder="Ví dụ: SUNMI T2s" value={form.modelCode ?? ""} /></label>
    </div>
  </>;
  const saleFields = <div className="admin-form-grid admin-equipment-row">
    <label className="admin-field" data-field="priceVnd" id="equipment-price">Giá bán (VNĐ)<input className="admin-input" inputMode="numeric" max={Number.MAX_SAFE_INTEGER} min={0} onChange={event => update("priceVnd", Math.max(0, Math.trunc(Number(event.target.value) || 0)))} type="number" value={form.priceVnd} /><small className="admin-help">{form.priceVnd > 0 ? `Hiện trên website: ${priceFormatter.format(form.priceVnd)}` : "Để 0 thì website ghi “Giá liên hệ”."}</small></label>
    <AdminHintedField hint="Website không hiện tình trạng hàng, chỉ khai cho Google kèm giá (thiết bị có giá). Giá trị này cũng ghi kèm liên hệ hỏi mua để nhân viên biết khách hỏi lúc hàng thế nào." label="Tình trạng hàng"><label className="admin-field" data-field="availability">Tình trạng hàng<AdminSelect onChange={event => update("availability", event.target.value as EquipmentAvailability)} value={form.availability ?? "in_stock"}>{equipmentAvailabilityValues.map(value => <option key={value} value={value}>{equipmentAvailabilityLabels[value]}</option>)}</AdminSelect></label></AdminHintedField>
    <label className="admin-field" data-field="warrantyMonths">Bảo hành (tháng)<input className="admin-input" max={1200} min={0} onChange={event => update("warrantyMonths", Math.max(0, Math.trunc(Number(event.target.value) || 0)))} type="number" value={form.warrantyMonths} /></label>
  </div>;
  const summaryField = <label className="admin-field" data-field="summary" htmlFor="equipment-summary">Mô tả ngắn<textarea className="admin-input" id="equipment-summary" maxLength={20_000} onChange={event => update("summary", event.target.value || null)} placeholder="Thiết bị dùng để làm gì, phù hợp với mô hình nào. Hiện trên thẻ ở trang danh sách và đầu trang chi tiết." rows={4} value={summary} /></label>;
  const coverField = <div data-field="image"><MediaPicker disabled={isSaving} social hint="Hiện trên thẻ ở trang danh sách và đầu trang chi tiết. Nên dùng ảnh nền trắng, thiết bị nằm giữa." label="Ảnh bìa" onChange={coverMediaId => update("coverMediaId", coverMediaId)} onUploadingChange={handleUploadingChange} preview value={form.coverMediaId} /></div>;
  const slugField = <AdminSlugField currentStatus={form.status} editing={editingSlug} id="equipment-slug" maxLength={180} onEditingChange={setEditingSlug} onValueChange={(slug) => { setSlugTouched(true); update("slug", slug); }} publicPath={publicPath} publishedLead="Thiết bị đang hiển thị" savedStatus={savedStatus} sourceNoun="tên" sourceText={form.name} touched={slugTouched} value={form.slug} />;
  const heroDetail = <>{identityFields}{saleFields}{summaryField}{coverField}{slugField}</>;
  const heroLocked = Boolean(form.pageLayout?.hero?.appearance?.locked);
  const lockedHint = <p className="admin-help">Phần này đang khóa chỉnh sửa. Mở khóa ở tab Bố cục trang.</p>;
  // Một thẻ của form chính; khóa theo phần tương ứng trong trình dựng.
  const lockable = (locked: boolean, children: ReactNode) => <>{locked ? lockedHint : null}<fieldset className="admin-fieldset-lock admin-equipment-fields" disabled={locked}>{children}</fieldset></>;
  const setExtraImages = (extraMediaIds: string[]) => update("pageLayout", { ...form.pageLayout, hero: { ...detailHeroLayoutSchema.parse(form.pageLayout?.hero ?? {}), extraMediaIds } });
  // Tab "Bố cục khối" của hai mục cố định: bố cục phần đầu trang và giao diện phần thông số (lưu trong cột page_layout).
  const heroLayoutDetail = <DetailHeroLayoutFields disabled={processing || !canEdit} name="equipment-hero-layout" onChange={hero => update("pageLayout", { ...form.pageLayout, hero })} onUploadingChange={handleUploadingChange} value={form.pageLayout?.hero} />;
  // Xóa/hiện lại (hidden) và khóa chỉnh sửa (locked) phần cố định; giữ nguyên nội dung và giao diện đã chọn.
  const toggleSection = (key: "specs" | "related" | "consult", field: "hidden" | "locked" = "hidden") => update("pageLayout", { ...form.pageLayout, [key]: { ...defaultAppearance, ...form.pageLayout?.[key], [field]: form.pageLayout?.[key]?.[field] ? undefined : true } });
  const toggleHeroLock = () => { const hero = detailHeroLayoutSchema.parse(form.pageLayout?.hero ?? {}); update("pageLayout", { ...form.pageLayout, hero: { ...hero, appearance: { ...defaultAppearance, ...hero.appearance, locked: hero.appearance?.locked ? undefined : true } } }); };
  const specsLayoutDetail = <AppearanceEditor disabled={processing || !canEdit} onChange={patch => update("pageLayout", { ...form.pageLayout, specs: { ...defaultAppearance, ...form.pageLayout?.specs, ...patch } })} onUploadingChange={handleUploadingChange} options={{ darkAllowed: true, height: true }} value={form.pageLayout?.specs} />;
  // "Thiết bị khác" và dải tư vấn cuối trang: nội dung tự lấy từ danh sách thiết bị và Cài đặt, nên chỉ có tab giao diện (nền, ảnh nền, khoảng cách).
  const relatedLayoutDetail = <AppearanceEditor disabled={processing || !canEdit} onChange={patch => update("pageLayout", { ...form.pageLayout, related: { ...defaultAppearance, ...form.pageLayout?.related, ...patch } })} onUploadingChange={handleUploadingChange} options={{ darkAllowed: true, height: true }} value={form.pageLayout?.related} />;
  const consultLayoutDetail = <AppearanceEditor disabled={processing || !canEdit} onChange={patch => update("pageLayout", { ...form.pageLayout, consult: { ...defaultAppearance, ...form.pageLayout?.consult, ...patch } })} onUploadingChange={handleUploadingChange} options={{ darkAllowed: true, autoLabel: "Tối (mặc định)", height: true }} value={form.pageLayout?.consult} />;
  const relatedDetail = <p className="admin-help">Tự hiện tối đa 4 thiết bị khác, ưu tiên cùng nhóm với thiết bị này. Không có nội dung để nhập; chỉnh giao diện ở tab Bố cục khối.</p>;
  const consultDetail = <p className="admin-help">Dải tư vấn cuối trang: nút Liên hệ mua hàng mở biểu mẫu hỏi mua đúng thiết bị này (liên hệ lưu kèm tên, giá và tình trạng hàng lúc khách gửi, xem ở Khách hàng tiềm năng); số hotline lấy từ Cài đặt › Thông tin website. Chỉnh giao diện ở tab Bố cục khối.</p>;
  const specsDetail = <SpecificationGroupsEditor onChange={specificationGroups => update("specificationGroups", specificationGroups)} value={form.specificationGroups} />;

  return (
    <form className={view === "form" ? "admin-post-editor admin-equipment-editor" : "admin-post-editor"} onSubmit={submit} ref={formRef}>
      {!canEdit ? <div className="col-span-full"><AdminNotice tone="info">Bạn chỉ có quyền xem nội dung này. Nội dung đang hiển thị cần thêm quyền xuất bản để sửa.</AdminNotice></div> : null}
      <fieldset disabled={processing} className="contents">
      <div aria-label="Cách sửa trang thiết bị" className="admin-block-tabs admin-equipment-views" role="tablist">{([["form", "Thông tin thiết bị"], ["layout", "Bố cục trang"]] as const).map(([key, label]) => <button aria-selected={view === key} className="admin-block-tabs__tab" key={key} onClick={() => setView(key)} role="tab" type="button">{label}</button>)}</div>
      <div className="admin-post-editor__main" onFocusCapture={view === "form" ? event => setSection((event.target as HTMLElement).closest("#equipment-specs") ? -2 : -1) : undefined}>
        {view === "form" ? <>
        <AdminEditorSection id="equipment-content" step={1} title="Thông tin cơ bản">
          {lockable(heroLocked, <>{identityFields}{summaryField}{slugField}</>)}
        </AdminEditorSection>
        <AdminEditorSection description="Giá và bảo hành hiện trên website. Để giá 0 thì website ghi “Giá liên hệ”." id="equipment-sale" step={2} title="Giá bán & bảo hành">
          {lockable(heroLocked, saleFields)}
        </AdminEditorSection>
        <AdminEditorSection description="Ảnh bìa hiện ở danh sách và đầu trang chi tiết. Thêm ảnh khác để khách xem nhiều góc." id="equipment-images" step={3} title="Hình ảnh">
          {lockable(heroLocked, <>{coverField}<HeroExtraImages disabled={processing || !canEdit} ids={form.pageLayout?.hero?.extraMediaIds ?? []} onChange={setExtraImages} onUploadingChange={handleUploadingChange} /></>)}
        </AdminEditorSection>
        <AdminEditorSection description="Chia theo nhóm, ví dụ Kết nối, Nguồn điện. Website hiện thành bảng theo từng nhóm." id="equipment-specs" step={4} title="Thông số kỹ thuật">
          {lockable(Boolean(form.pageLayout?.specs?.locked), specsDetail)}
        </AdminEditorSection>
        </> : <AdminEditorSection description="Từ phần đầu trang, thông số kỹ thuật đến các phần còn lại: chọn từng phần ở danh sách bên trái hoặc bấm trực tiếp trên trang xem trước để sửa. Đường dẫn sửa ngay trong phần đầu trang; SEO ở mục bên dưới." id="equipment-content" title="Bố cục trang thiết bị">
          <CmsPageBuilder openIndex={section ?? -1} onOpenIndexChange={setSection} leads={[{ label: "Phần đầu trang", detail: heroDetail, layoutDetail: heroLayoutDetail, locked: form.pageLayout?.hero?.appearance?.locked, onToggleLocked: toggleHeroLock }, { label: "Thông số kỹ thuật", detail: specsDetail, layoutDetail: specsLayoutDetail, hidden: form.pageLayout?.specs?.hidden, onToggleHidden: () => toggleSection("specs"), locked: form.pageLayout?.specs?.locked, onToggleLocked: () => toggleSection("specs", "locked") }]} tails={[{ label: "Thiết bị khác", detail: relatedDetail, layoutDetail: relatedLayoutDetail, hidden: form.pageLayout?.related?.hidden, onToggleHidden: () => toggleSection("related"), locked: form.pageLayout?.related?.locked, onToggleLocked: () => toggleSection("related", "locked") }, { label: "Dải tư vấn", detail: consultDetail, layoutDetail: consultLayoutDetail, hidden: form.pageLayout?.consult?.hidden, onToggleHidden: () => toggleSection("consult"), locked: form.pageLayout?.consult?.locked, onToggleLocked: () => toggleSection("consult", "locked") }]} readOnly={!canEdit} documentId={id} document={{ kind: "equipment", values: form }} blocks={form.blocks ?? []} onChange={blocks => update("blocks", blocks)} disabled={processing} onUploadingChange={handleUploadingChange} showGroupPicker />
        </AdminEditorSection>}
        <details className="admin-post-editor__panel">
          <summary><span><strong>Google &amp; chia sẻ mạng xã hội</strong><small>Mặc định lấy từ tên và mô tả ngắn — chỉ mở khi muốn đặt riêng.</small></span><AdminStatusBadge tone={seoPassed === checks.length ? "success" : "warning"}>SEO {seoPassed}/{checks.length} đạt</AdminStatusBadge></summary>
          <div className="admin-post-editor__panel-body">
            <SeoAssistant checkIds={seoCheckIds} guideKind="equipment" content={seoContent} excerpt={summary} focusKeyword={form.seo?.focusKeyword ?? ""} hasCover={Boolean(form.coverMediaId)} onFocusKeywordChange={focusKeyword => update("seo", { ...form.seo, focusKeyword: focusKeyword || undefined })} onChange={(field, value) => update(field, value || null)} path={publicPath} seoDescription={form.seoDescription ?? ""} seoTitle={form.seoTitle ?? ""} slug={form.slug} title={form.name} />
            <ContentSeoEditor value={form.seo ?? {}} onChange={seo => update("seo", seo)} title={form.seoTitle || form.name} description={form.seoDescription || form.summary || ""} disabled={processing || !canEdit} onUploadingChange={handleUploadingChange} />
            <label className="admin-field">Địa chỉ chính thức của nội dung (nâng cao)<input className="admin-input" onChange={event => update("canonicalUrl", event.target.value || null)} placeholder="Chỉ điền khi nội dung này được sao chép từ một địa chỉ khác" type="url" value={form.canonicalUrl ?? ""} /></label>
          </div>
        </details>
        {id ? <details className="admin-post-editor__panel" onToggle={(event) => setHistoryOpen(event.currentTarget.open)}>
          <summary><span><strong>Lịch sử phiên bản</strong><small>Xem lại hoặc khôi phục bản đã lưu</small></span></summary>
          {historyOpen ? <div className="admin-post-editor__panel-body"><RevisionHistory disabled={isDirty || processing} expectedVersion={version} id={id} target="equipment" /></div> : null}
        </details> : null}
      </div>

      <aside aria-label="Thiết lập thiết bị" className="admin-post-editor__side">
        <section className="admin-content-section">
          <header className="admin-post-editor__card-head"><h3>Xuất bản</h3>{item ? <PublishedPreviewLink kind="equipment" slug={item.slug} status={savedStatus} /> : null}</header>
          {savedStatus ? <p className="admin-post-editor__state"><AdminStatusBadge tone={contentStatusBadge[savedStatus].tone}>{contentStatusBadge[savedStatus].label}</AdminStatusBadge></p> : <p className="admin-help">Thiết bị mới — chưa lưu.</p>}
          <ContentStatusChoice canPublish={canPublish} noun={noun} onChange={(status) => update("status", status)} savedStatus={savedStatus} value={form.status} />
          {form.status === "scheduled" ? <label className="admin-field">Thời điểm đăng<AdminInput onChange={event => update("scheduledAt", event.target.value ? new Date(event.target.value) : null)} required type="datetime-local" value={formatLocalDateTime(form.scheduledAt)} /></label> : null}
          {goingLive ? <PrepublishHints missing={missing} /> : null}
        </section>
        <section className="admin-content-section">
          <header><h3>Hiển thị trên website</h3></header>
          <AdminCheckbox checked={form.isFeatured} onChange={event => update("isFeatured", event.target.checked)}>Đánh dấu nổi bật</AdminCheckbox>
          <AdminHintedField hint="Số nhỏ hiện trước." label="Thứ tự trong danh sách"><label className="admin-field">Thứ tự trong danh sách<input className="admin-input" max={10_000} min={0} onChange={event => update("sortOrder", Math.max(0, Number(event.target.value) || 0))} type="number" value={form.sortOrder} /></label></AdminHintedField>
        </section>
      </aside>

      <AdminEditorActions><p className={isDirty ? "admin-help admin-text-warning" : "admin-help"} role="status">{isDirty ? "Có thay đổi chưa lưu." : savedStatus ? `Đã lưu · ${contentStatusBadge[savedStatus].label}` : "Thiết bị mới chưa lưu."}</p><AdminButton disabled={processing} permission={id ? "equipment.update" : "equipment.create"} title="Phím tắt: Ctrl+S" type="submit">{isUploading ? "Đang tải ảnh…" : isSaving ? "Đang lưu..." : contentSubmitLabel(form.status, savedStatus, noun)}</AdminButton></AdminEditorActions>
      </fieldset>
      {view === "form" ? <div className="admin-post-editor__preview admin-equipment-preview"><BuilderLivePreview document={{ kind: "equipment", values: form }} documentId={id} onSelect={pickInPreview} selectedIndex={section} /></div> : null}
    </form>
  );
}
