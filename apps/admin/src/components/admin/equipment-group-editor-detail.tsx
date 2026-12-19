"use client";

import { adminApiError, readAdminJson } from "@/lib/admin-api";
import { useCallback, useEffect, useRef, useState, type Dispatch, type FormEvent, type SetStateAction } from "react";
import { useRouter } from "next/navigation";

import { equipmentGroupInputSchema, type EquipmentGroupInput } from "@iorder/shared/server/equipment/equipment.contract";
import { parseSavedEntityId } from "@/lib/admin-detail-payload";
import { toSlug } from "@/lib/slug";
import { siteSlugProblem, type ContentSite } from "@/lib/site-slug";
import { branchSiteConfig } from "@iorder/shared/server/shared/branch-site-paths";
import { branchAdminHref, branchProductsAdminHref } from "@/lib/branch-admin";

import { MediaPicker } from "./media-picker";
import { AdminButton } from "./ui/admin-button";
import { AdminDetailPanel } from "./ui/admin-detail-panel";
import { AdminEditorActions } from "./ui/admin-editor-actions";
import { AdminNotice, useAdminToast } from "./ui/admin-feedback";
import { useAdminPermissions } from "./ui/admin-permissions";
import { useNavigationGuard } from "./ui/use-navigation-guard";
import { createTransientDraftStore } from "./ui/transient-draft-store";
import { AdminFormField } from "./ui/admin-form-field";
import { AdminHelpTip } from "./ui/admin-help-tip";
import { useAdminFormValidation } from "./ui/use-admin-form-validation";
import { AdminCheckbox } from "./ui/admin-checkbox";

export type EquipmentGroupRecord = EquipmentGroupInput & { id: string; version: number };

const blankGroup: EquipmentGroupInput = { name: "", slug: "", description: null, coverMediaId: null, sortOrder: 0, isEnabled: true };
const groupDrafts = createTransientDraftStore<EquipmentGroupInput>();

function toForm(group?: EquipmentGroupRecord, canPublish = true): EquipmentGroupInput {
  return group ? { name: group.name, slug: group.slug, description: group.description, coverMediaId: group.coverMediaId, sortOrder: group.sortOrder, isEnabled: group.isEnabled } : { ...blankGroup, isEnabled: canPublish };
}

type Branch = ReturnType<typeof branchSiteConfig>;
type GroupValidation = ReturnType<typeof useAdminFormValidation<keyof typeof groupFields>>;
type SetGroupForm = Dispatch<SetStateAction<EquipmentGroupInput>>;

const groupFields = {
  name: { label: "Tên nhóm", message: "Nhập tên nhóm từ 1 đến 180 ký tự." },
  slug: { label: "Đường dẫn", message: "Nhập đường dẫn tối đa 180 ký tự, chỉ gồm chữ thường không dấu, số và dấu gạch ngang." },
  description: { label: "Mô tả", message: "Mô tả không được vượt quá 10.000 ký tự." },
  sortOrder: { label: "Thứ tự hiển thị", message: "Nhập số nguyên từ 0 đến 10.000." },
  coverMediaId: { label: "Ảnh bìa", message: "Chọn lại ảnh bìa từ thư viện." },
  isEnabled: { label: "Hiển thị", message: "Chọn trạng thái hiển thị hợp lệ." },
};

// Thanh vị trí và nút đóng theo website của nhóm (website chính hoặc website nhánh).
function groupLocation(site: ContentSite) {
  const branch = site === "main" ? undefined : branchSiteConfig(site);
  const listHref = branch ? branchProductsAdminHref(branch, "groups") : "/admin/equipment?tab=groups";
  const crumbs = branch
    ? [{ label: branch.name, href: branchAdminHref(branch) }, { label: `Danh mục ${branch.shortName}`, href: listHref }]
    : [{ label: "Trang website" }, { label: "Sản phẩm", href: "/admin/website/products" }, { label: "Nhóm thiết bị", href: listHref }];
  return { branch, listHref, crumbs };
}

function autoGroupSlug(branch: Branch | undefined, name: string) {
  return branch && name.trim() ? `${branch.slugPrefix}${toSlug(name, 180 - branch.slugPrefix.length)}` : toSlug(name, 180);
}

function groupStatusText({ busy, dirty, entityId, isUploading }: { busy: boolean; dirty: boolean; entityId: string | undefined; isUploading: boolean }) {
  if (isUploading) return "Đang tải ảnh bìa…";
  if (busy) return "Đang lưu nhóm thiết bị…";
  if (dirty) return "Có thay đổi chưa lưu.";
  return entityId ? "Không có thay đổi chưa lưu." : "Nhập thông tin để tạo nhóm thiết bị.";
}

function GroupInfoSection({ branch, form, setForm, setSlugTouched, slugTouched, validation }: { branch: Branch | undefined; form: EquipmentGroupInput; setForm: SetGroupForm; setSlugTouched: (value: boolean) => void; slugTouched: boolean; validation: GroupValidation }) {
  return <section className="admin-content-section">
    <header><div className="admin-label-row"><h2>Thông tin nhóm</h2><AdminHelpTip label="Giải thích: Thông tin nhóm">Tên và đường dẫn công khai để khách hàng tìm thiết bị theo nhóm.</AdminHelpTip></div></header>
    <div className="admin-form-grid">
      <AdminFormField id={validation.props("name").id} label="Tên nhóm" error={validation.message("name")}><input {...validation.props("name")} onChange={(event) => { const name = event.target.value; setForm(current => ({ ...current, name, ...(slugTouched ? {} : { slug: autoGroupSlug(branch, name) }) })); }} required value={form.name} /></AdminFormField>
      <AdminFormField id={validation.props("slug").id} hint={`Tự tạo theo tên cho tới khi bạn sửa. Chỉ dùng chữ thường không dấu, số và dấu gạch ngang.${branch ? ` Danh mục ${branch.shortName} luôn bắt đầu bằng ${branch.slugPrefix}.` : ""}`} label="Đường dẫn" error={validation.message("slug")}><input {...validation.props("slug")} onChange={(event) => { setSlugTouched(true); setForm({ ...form, slug: event.target.value }); }} required value={form.slug} /></AdminFormField>
    </div>
    <AdminFormField id={validation.props("description").id} label="Mô tả" error={validation.message("description")}><textarea {...validation.props("description")} className="min-h-28" onChange={(event) => setForm({ ...form, description: event.target.value || null })} value={form.description ?? ""} /></AdminFormField>
  </section>;
}

function GroupDisplaySection({ canPublish, form, setForm, validation }: { canPublish: boolean; form: EquipmentGroupInput; setForm: SetGroupForm; validation: GroupValidation }) {
  return <section className="admin-content-section">
    <header><div className="admin-label-row"><h2>Hiển thị</h2><AdminHelpTip label="Giải thích: Hiển thị">Kiểm soát vị trí và khả năng hiển thị trên website.</AdminHelpTip></div></header>
    <div className="admin-form-grid"><AdminFormField id={validation.props("sortOrder").id} label="Thứ tự hiển thị" error={validation.message("sortOrder")}><input {...validation.props("sortOrder")} min={0} max={10000} onChange={(event) => setForm({ ...form, sortOrder: Number(event.target.value) })} type="number" value={form.sortOrder} /></AdminFormField><AdminCheckbox className="self-end" checked={form.isEnabled} disabled={!canPublish} onChange={(event) => setForm({ ...form, isEnabled: event.target.checked })}>Hiển thị nhóm trên website{canPublish ? null : <small className="font-medium text-[var(--cms-muted)]">Cần quyền xuất bản thiết bị</small>}</AdminCheckbox></div>
  </section>;
}

type GroupActionsProps = { busy: boolean; canEdit: boolean; dirty: boolean; entityId: string | undefined; isUploading: boolean; onDiscard: () => void };

function GroupActions(props: GroupActionsProps) {
  const { busy, canEdit, dirty, entityId, isUploading, onDiscard } = props;
  const processing = busy || isUploading;
  return <AdminEditorActions><p role="status">{groupStatusText(props)}</p>{dirty ? <AdminButton disabled={processing} onClick={onDiscard} variant="secondary">Bỏ thay đổi</AdminButton> : null}<AdminButton disabled={processing || !dirty || !canEdit} permission={entityId ? "equipment.update" : "equipment.create"} type="submit">{busy ? "Đang lưu…" : "Lưu nhóm thiết bị"}</AdminButton></AdminEditorActions>;
}

function readOnlyNotice(group: EquipmentGroupRecord | undefined, canPublish: boolean) {
  return group?.isEnabled && !canPublish ? "Nhóm đang hiển thị trên website. Bạn cần quyền xuất bản thiết bị để sửa nhóm này." : "Bạn chỉ có quyền xem nhóm thiết bị này.";
}

// site: nhóm của website chính (Sản phẩm › Nhóm thiết bị) hoặc danh mục của một website nhánh (vd. iOrder EV, đường dẫn ev-…): thanh vị trí, nút đóng và
// đường dẫn tự sinh theo đúng website đó.
export function EquipmentGroupEditorDetail({ group, site }: { group?: EquipmentGroupRecord; site: ContentSite }) {
  const { branch, listHref, crumbs } = groupLocation(site);
  const router = useRouter();
  const { can } = useAdminPermissions();
  const canPublish = can("equipment.publish");
  const [entityId, setEntityId] = useState(group?.id);
  const canEdit = can(entityId ? "equipment.update" : "equipment.create") && (canPublish || !group?.isEnabled);
  const draftKey = `${router.bfcacheId}:${group?.id ?? "new"}`;
  const serverBaseline = JSON.stringify(toForm(group, canPublish));
  const { show: showToast } = useAdminToast();
  const [form, setForm] = useState<EquipmentGroupInput>(() => groupDrafts.read(draftKey, serverBaseline) ?? toForm(group, canPublish));
  const [savedForm, setSavedForm] = useState<EquipmentGroupInput>(() => toForm(group, canPublish));
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  // Version vừa lưu nhớ cục bộ: props chỉ cập nhật sau router.refresh(), lưu liên tiếp không được gửi version cũ.
  const version = useRef(group?.version ?? 0);
  const groupVersion = group?.version;
  useEffect(() => { if (groupVersion !== undefined && groupVersion > version.current) version.current = groupVersion; }, [groupVersion]);
  const uploading = useRef(false);
  const [isUploading, setIsUploading] = useState(false);
  const handleUploadingChange = useCallback((pending: boolean) => {
    uploading.current = pending;
    setIsUploading(pending);
  }, []);
  const processing = busy || isUploading;
  useNavigationGuard(processing, () => showToast("Đang xử lý nhóm thiết bị. Vui lòng chờ trước khi rời trang.", "info"));
  const [error, setError] = useState<string>();
  const [slugTouched, setSlugTouched] = useState(() => Boolean(group || groupDrafts.read(draftKey, serverBaseline)?.slug));
  const validation = useAdminFormValidation("equipment-group", groupFields);
  const dirty = JSON.stringify(form) !== JSON.stringify(savedForm);
  useEffect(() => {
    if (dirty) groupDrafts.write(draftKey, serverBaseline, form);
    else groupDrafts.remove(draftKey);
  }, [draftKey, serverBaseline, form, dirty]);

  function validGroup() {
    const parsed = equipmentGroupInputSchema.superRefine((values, context) => {
      const problem = siteSlugProblem(values.slug, site, "Danh mục");
      if (problem) context.addIssue({ code: "custom", path: ["slug"], message: problem });
    }).safeParse(form);
    if (!parsed.success) { validation.report(parsed.error.issues); return null; }
    validation.reset();
    return parsed.data;
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current || uploading.current || !dirty || !canEdit) return;
    setError(undefined);
    const data = validGroup();
    if (!data) return;
    saving.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const response = await fetch("/api/v1/admin/equipment", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "groups", id: entityId ?? null, values: data, ...(entityId ? { expectedVersion: version.current } : {}) }) });
      const payload = await readAdminJson(response);
      if (!response.ok) throw adminApiError(payload, "Không thể lưu nhóm thiết bị.");
      const savedId = parseSavedEntityId(payload, entityId);
      // Chỉ đánh dấu đúng bản đã gửi; thay đổi nhập thêm khi request đang chạy vẫn dirty.
      setForm(data);
      setSavedForm(data);
      if (entityId) version.current += 1;
      setEntityId(savedId);
      setSlugTouched(true);
      showToast(entityId ? "Đã lưu nhóm thiết bị." : "Đã tạo nhóm thiết bị.", "success");
      router.replace(`/admin/equipment/groups?edit=${savedId}${branch ? `&site=${branch.id}` : ""}`);
      router.refresh();
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Không kết nối được máy chủ.";
      setError(message);
      showToast(message, "error");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }

  function discardChanges() {
    if (saving.current || uploading.current) return;
    setForm(savedForm);
    setSlugTouched(Boolean(entityId));
    setError(undefined);
    validation.reset();
  }

  return <AdminDetailPanel backHref={listHref} crumbs={crumbs} hasUnsavedChanges={dirty} help={group ? "Cập nhật thông tin dùng để phân loại các thiết bị cùng nhóm." : "Tạo nhóm trước, sau đó thêm các thiết bị thuộc nhóm này."} notice={error ? <AdminNotice tone="error">{error}</AdminNotice> : undefined} title={group?.name ?? "Thêm nhóm thiết bị"}>
    <form className="grid gap-4" noValidate onSubmit={save}>
      {!canEdit ? <AdminNotice tone="info">{readOnlyNotice(group, canPublish)}</AdminNotice> : null}
      {validation.summary}
      <fieldset className="grid min-w-0 gap-4" disabled={processing || !canEdit}>
      <GroupInfoSection branch={branch} form={form} setForm={setForm} setSlugTouched={setSlugTouched} slugTouched={slugTouched} validation={validation} />
      <GroupDisplaySection canPublish={canPublish} form={form} setForm={setForm} validation={validation} />
      <section className="admin-content-section"><header><div className="admin-label-row"><h2>Ảnh bìa</h2><AdminHelpTip label="Giải thích: Ảnh bìa">Ảnh đại diện cho nhóm thiết bị khi hiển thị trên website.</AdminHelpTip></div></header><div {...validation.props("coverMediaId")} tabIndex={-1}><MediaPicker compact disabled={busy || !canEdit} label="Ảnh bìa" onUploadingChange={handleUploadingChange} onChange={(coverMediaId) => setForm(current => ({ ...current, coverMediaId }))} value={form.coverMediaId} /></div>{validation.message("coverMediaId")}</section>
      </fieldset>
      <GroupActions busy={busy} canEdit={canEdit} dirty={dirty} entityId={entityId} isUploading={isUploading} onDiscard={discardChanges} />
    </form>
  </AdminDetailPanel>;
}
