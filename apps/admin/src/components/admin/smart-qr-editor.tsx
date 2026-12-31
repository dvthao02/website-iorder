"use client";

import { useRouter } from "next/navigation";
import { useCallback, useRef, useState, type Dispatch, type FormEvent, type SetStateAction } from "react";
import { z } from "zod";

import {
  smartQrCreateSchema, smartQrMarginMax, smartQrPathPrefix, smartQrPublicPath, smartQrSchema, smartQrSizeRange, smartQrSlugMaxLength, smartQrStoreHint, smartQrUpdateSchema, type SmartQr,
} from "@iorder/shared/server/smart-qr/smart-qr.contract";
import { AdminApiError, requestAdminJson } from "@/lib/admin-api";
import { toSlug } from "@/lib/slug";

import { MediaPicker } from "./media-picker";
import { formValues, previewStyle, smartQrFormOf, type SmartQrForm } from "./smart-qr-form";
import { SmartQrPreview } from "./smart-qr-preview";
import { smartQrCrumbs, smartQrEditHref, smartQrListHref, SmartQrTabs } from "./smart-qr-tabs";
import { AdminButton } from "./ui/admin-button";
import { AdminDetailPanel } from "./ui/admin-detail-panel";
import { AdminEditorActions } from "./ui/admin-editor-actions";
import { AdminNotice, useAdminToast } from "./ui/admin-feedback";
import { AdminFormField } from "./ui/admin-form-field";
import { AdminInput } from "./ui/admin-input";
import { useAdminPermissions } from "./ui/admin-permissions";
import { AdminSwitch } from "./ui/admin-switch";
import { useAdminFormValidation, type AdminFormValidation } from "./ui/use-admin-form-validation";
import { useNavigationGuard } from "./ui/use-navigation-guard";
import { usePublicSiteUrl } from "./website-origin-context";

const linkMessage = "Nhập link đầy đủ bắt đầu bằng https://.";
const fields = {
  name: { label: "Tên mã QR", message: "Nhập tên từ 1 đến 120 ký tự." },
  slug: { label: "Đường dẫn cố định", message: `Nhập tối đa ${smartQrSlugMaxLength} ký tự, chỉ gồm chữ thường không dấu, số và dấu gạch ngang giữa các từ.` },
  defaultUrl: { label: "URL mặc định", message: linkMessage },
  androidUrl: { label: "Link Android", message: linkMessage },
  iosUrl: { label: "Link iPhone, iPad", message: linkMessage },
  "style.size": { label: "Cỡ ảnh", message: `Nhập số nguyên từ ${smartQrSizeRange.min} đến ${smartQrSizeRange.max}.` },
  "style.margin": { label: "Khoảng trắng quanh mã", message: `Nhập số nguyên từ 0 đến ${smartQrMarginMax}.` },
  "style.foreground": { label: "Màu mã", message: "Nhập mã màu dạng #0d5fc7." },
  "style.background": { label: "Màu nền", message: "Nhập mã màu dạng #ffffff." },
  logoMediaId: { label: "Logo", message: "Chọn lại ảnh logo từ thư viện." },
};
type Field = keyof typeof fields;
type SectionProps = { form: SmartQrForm; setForm: Dispatch<SetStateAction<SmartQrForm>>; validation: AdminFormValidation<Field> };

function DestinationField({ field, form, setForm, validation, label, hint, placeholder, note }: SectionProps & { field: "androidUrl" | "iosUrl" | "defaultUrl"; label: string; hint: string; placeholder: string; note?: string | null }) {
  const props = validation.props(field);
  const noteId = `${props.id}-note`;
  return <AdminFormField error={validation.message(field)} hint={hint} id={props.id} label={label} wide>
    <AdminInput {...props} aria-describedby={[props["aria-describedby"], note ? noteId : ""].filter(Boolean).join(" ") || undefined} autoCapitalize="none" autoComplete="off" inputMode="url" maxLength={2000} onChange={(event) => setForm((current) => ({ ...current, [field]: event.target.value }))} placeholder={placeholder} spellCheck={false} value={form[field]} />
    {note ? <span className="admin-smart-qr__hint" id={noteId}>{note}</span> : null}
  </AdminFormField>;
}

function ColorField({ field, form, setForm, validation, label }: SectionProps & { field: "foreground" | "background"; label: string }) {
  const key = `style.${field}` as const;
  const props = validation.props(key);
  const value = form[field];
  const change = (next: string) => setForm((current) => ({ ...current, [field]: next }));
  return <AdminFormField error={validation.message(key)} id={props.id} label={label}>
    <div className="admin-smart-qr__color">
      <input aria-label={`Bảng chọn ${label.toLocaleLowerCase("vi")}`} onChange={(event) => change(event.target.value)} type="color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"} />
      <AdminInput {...props} autoComplete="off" maxLength={7} onChange={(event) => change(event.target.value)} spellCheck={false} value={value} />
    </div>
  </AdminFormField>;
}

function NumberField({ field, form, setForm, validation, label, hint, min, max, step }: SectionProps & { field: "size" | "margin"; label: string; hint: string; min: number; max: number; step?: number }) {
  const key = `style.${field}` as const;
  const props = validation.props(key);
  return <AdminFormField error={validation.message(key)} hint={hint} id={props.id} label={label}>
    <AdminInput {...props} inputMode="numeric" max={max} min={min} onChange={(event) => setForm((current) => ({ ...current, [field]: event.target.value }))} step={step} type="number" value={form[field]} />
  </AdminFormField>;
}

function IdentitySection({ code, ...props }: SectionProps & { code: SmartQr | undefined }) {
  const { form, setForm, validation } = props;
  // Đường dẫn tự theo tên cho tới khi người dùng tự sửa; xóa trắng thì lại theo tên.
  const [slugTouched, setSlugTouched] = useState(Boolean(form.slug));
  return <section className="admin-content-section">
    <h2>Thông tin mã</h2>
    <div className="admin-form-grid">
      <AdminFormField error={validation.message("name")} id={validation.props("name").id} label="Tên mã QR"><AdminInput {...validation.props("name")} maxLength={120} onChange={(event) => { const name = event.target.value; setForm((current) => ({ ...current, name, ...(code || (slugTouched && current.slug) ? {} : { slug: toSlug(name, smartQrSlugMaxLength) }) })); }} placeholder="Ví dụ: Tải ứng dụng iOrder" value={form.name} /></AdminFormField>
      <AdminFormField error={validation.message("slug")} hint="Phần cuối của địa chỉ nằm trong mã QR. Không đổi được sau khi tạo để mã đã in luôn dùng được." id={validation.props("slug").id} label="Đường dẫn cố định">
        <div className="admin-smart-qr__slug"><span aria-hidden="true">{smartQrPathPrefix}/</span><AdminInput {...validation.props("slug")} autoCapitalize="none" autoComplete="off" maxLength={smartQrSlugMaxLength} onChange={(event) => { setSlugTouched(true); setForm((current) => ({ ...current, slug: event.target.value })); }} placeholder="tai-ung-dung" readOnly={Boolean(code)} spellCheck={false} value={form.slug} /></div>
      </AdminFormField>
    </div>
    <AdminSwitch checked={form.isEnabled} description="Tắt thì người quét thấy trang báo mã ngừng hoạt động; bật lại là dùng tiếp được mã đã in." label="Cho phép quét" onChange={(isEnabled) => setForm((current) => ({ ...current, isEnabled }))} />
  </section>;
}

function DestinationSection(props: SectionProps) {
  return <section className="admin-content-section">
    <h2>Link đích theo thiết bị</h2>
    <div className="admin-form-grid">
      <DestinationField {...props} field="androidUrl" hint="Người quét bằng điện thoại, máy tính bảng Android. Bỏ trống thì dùng URL mặc định." label="Link Android" note={smartQrStoreHint("android", props.form.androidUrl)} placeholder="https://play.google.com/store/apps/details?id=…" />
      <DestinationField {...props} field="iosUrl" hint="Người quét bằng iPhone hoặc iPad. Bỏ trống thì dùng URL mặc định." label="Link iPhone, iPad" note={smartQrStoreHint("ios", props.form.iosUrl)} placeholder="https://apps.apple.com/vn/app/…" />
      <DestinationField {...props} field="defaultUrl" hint="Dùng cho Windows, macOS, thiết bị không nhận ra và khi link Android hoặc iOS bỏ trống." label="URL mặc định" placeholder="https://…" />
    </div>
  </section>;
}

function StyleSection({ logoPicker, ...props }: SectionProps & { logoPicker: React.ReactNode }) {
  return <section className="admin-content-section">
    <h2>Kiểu mã QR</h2>
    <div className="admin-form-grid">
      <ColorField {...props} field="foreground" label="Màu mã" />
      <ColorField {...props} field="background" label="Màu nền" />
      <NumberField {...props} field="size" hint={`Cạnh ảnh khi tải về, từ ${smartQrSizeRange.min} đến ${smartQrSizeRange.max} điểm ảnh. In khổ lớn nên dùng tệp SVG.`} label="Cỡ ảnh (px)" max={smartQrSizeRange.max} min={smartQrSizeRange.min} step={64} />
      <NumberField {...props} field="margin" hint="Viền trống quanh mã, tính theo số ô vuông của mã. Chuẩn QR là 4." label="Khoảng trắng quanh mã (ô)" max={smartQrMarginMax} min={0} />
    </div>
    {logoPicker}
  </section>;
}

function statusText({ busy, uploading, dirty, isNew }: { busy: boolean; uploading: boolean; dirty: boolean; isNew: boolean }) {
  if (uploading) return "Đang tải logo…";
  if (busy) return "Đang lưu mã QR…";
  if (dirty) return isNew ? "Mã chưa được tạo." : "Có thay đổi chưa lưu.";
  return isNew ? "Nhập thông tin để tạo mã QR." : "Không có thay đổi chưa lưu.";
}

const savedSchema = z.object({ code: smartQrSchema });

export function SmartQrEditor({ code: initialCode }: { code?: SmartQr }) {
  const router = useRouter();
  const { can } = useAdminPermissions();
  const { show } = useAdminToast();
  const publicUrl = usePublicSiteUrl();
  const [code, setCode] = useState(initialCode);
  const canEdit = can(code ? "smart_qr.update" : "smart_qr.create");
  const [saved, setSaved] = useState<SmartQrForm>(() => {
    const home = publicUrl("/");
    return smartQrFormOf(initialCode, home.startsWith("https://") ? home : "");
  });
  const [form, setForm] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const saving = useRef(false);
  const validation = useAdminFormValidation<Field>("smart-qr", fields);
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const processing = busy || isUploading;
  const onBlocked = useCallback(() => show("Đang xử lý mã QR. Vui lòng chờ trước khi rời trang.", "info"), [show]);
  useNavigationGuard(processing, onBlocked);

  /** Yêu cầu gửi lên, null khi biểu mẫu còn lỗi (đã chỉ ra ở từng ô). */
  function validRequest() {
    const parsed = code
      ? smartQrUpdateSchema.safeParse({ expectedVersion: code.version, values: formValues(form) })
      : smartQrCreateSchema.safeParse({ ...formValues(form), slug: form.slug });
    if (parsed.success) { validation.reset(); return parsed.data; }
    validation.report(parsed.error.issues, code ? "values" : undefined);
    show("Còn thông tin chưa đúng. Hãy kiểm tra các ô được đánh dấu.", "error");
    return null;
  }

  function showFailure(error: unknown) {
    const message = error instanceof Error ? error.message : "Không kết nối được máy chủ.";
    const field = error instanceof AdminApiError ? error.details?.field : undefined;
    if (typeof field === "string" && field in fields) validation.report([{ code: "custom", path: [field], message, input: undefined }]);
    show(message, "error");
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current || isUploading || !dirty || !canEdit) return;
    const request = validRequest();
    if (!request) return;
    saving.current = true;
    setBusy(true);
    try {
      const payload = await requestAdminJson(code ? `/api/v1/admin/smart-qr/${code.id}` : "/api/v1/admin/smart-qr", code ? "PUT" : "POST", request, "Không lưu được mã QR.");
      const next = savedSchema.parse(payload).code;
      const nextForm = smartQrFormOf(next);
      setCode(next);
      setSaved(nextForm);
      setForm(nextForm);
      show(code ? "Đã lưu mã QR. Link mới áp dụng ngay, không cần in lại mã." : "Đã tạo mã QR.", "success");
      if (!code) router.replace(smartQrEditHref(next.id));
      router.refresh();
    } catch (error) { showFailure(error); }
    finally { saving.current = false; setBusy(false); }
  }

  const section = { form, setForm, validation };
  const logoPicker = <div className="admin-field">
    <span>Logo giữa mã</span>
    <div {...validation.props("logoMediaId")} tabIndex={-1}><MediaPicker compact disabled={busy || !canEdit} hint="Nên dùng ảnh vuông, nền trong suốt. Logo chiếm khoảng một phần tư cạnh mã nên mã vẫn quét được." label="Logo" onChange={(logoMediaId) => setForm((current) => ({ ...current, logoMediaId }))} onUploadingChange={setIsUploading} value={form.logoMediaId} /></div>
    {validation.message("logoMediaId")}
  </div>;

  return <AdminDetailPanel backHref={smartQrListHref} crumbs={smartQrCrumbs} description={code ? smartQrPublicPath(code.slug) : undefined} hasUnsavedChanges={dirty} title={code?.name ?? "Tạo mã QR"}>
    {code ? <SmartQrTabs id={code.id} value="settings" /> : null}
    <form className="admin-smart-qr" noValidate onSubmit={save}>
      <fieldset className="admin-smart-qr__form" disabled={processing || !canEdit}>
        {!canEdit ? <AdminNotice tone="info">Bạn chỉ có quyền xem mã QR này.</AdminNotice> : null}
        {validation.summary}
        <IdentitySection {...section} code={code} />
        <DestinationSection {...section} />
        <StyleSection {...section} logoPicker={logoPicker} />
      </fieldset>
      <SmartQrPreview isEnabled={code?.isEnabled ?? true} isSaved={Boolean(code)} logoMediaId={form.logoMediaId} name={form.name} slug={form.slug} style={previewStyle(form)} />
      <AdminEditorActions><p role="status">{statusText({ busy, uploading: isUploading, dirty, isNew: !code })}</p>{dirty ? <AdminButton disabled={processing} onClick={() => { setForm(saved); validation.reset(); }} variant="secondary">Bỏ thay đổi</AdminButton> : null}<AdminButton disabled={processing || !dirty || !canEdit} permission={code ? "smart_qr.update" : "smart_qr.create"} type="submit">{busy ? "Đang lưu…" : code ? "Lưu mã QR" : "Tạo mã QR"}</AdminButton></AdminEditorActions>
    </form>
  </AdminDetailPanel>;
}
