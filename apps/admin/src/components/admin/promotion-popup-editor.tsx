"use client";

import { useState, type FormEvent, type MouseEvent } from "react";
import { flushSync } from "react-dom";

import { defaultPromotionPopup, promotionPopupSchema, type PromotionPopupSettings } from "@iorder/shared/server/settings/consult-popup.contract";
import { MediaPicker } from "./media-picker";
import { PopupDisplayFields, PopupSiblingNote, PopupStatusSwitch } from "./popup-display-fields";
import { PromotionPreview, previewDevices, type PreviewDevice } from "./popup-preview";
import { usePopupSettingEditor } from "./use-popup-setting-editor";
import { AdminButton } from "./ui/admin-button";
import { useAdminConfirm } from "./ui/admin-confirm-dialog";
import { AdminEditorActions } from "./ui/admin-editor-actions";
import { AdminNotice } from "./ui/admin-feedback";
import { AdminFilterTabs } from "./ui/admin-filter-tabs";
import { AdminFormField } from "./ui/admin-form-field";
import { useNavigationGuard } from "./ui/use-navigation-guard";

type PromoLayout = PromotionPopupSettings["layout"];

const fields: Record<keyof PromotionPopupSettings, { label: string; message: string }> = {
  enabled: { label: "Trạng thái", message: "Chọn trạng thái quảng cáo." },
  layout: { label: "Mẫu hiển thị", message: "Chọn một mẫu hiển thị quảng cáo." },
  title: { label: "Tiêu đề", message: "Nhập tiêu đề quảng cáo, tối đa 120 ký tự." },
  description: { label: "Mô tả", message: "Mô tả quảng cáo tối đa 400 ký tự." },
  mediaId: { label: "Ảnh quảng cáo", message: "Chọn ảnh quảng cáo từ thư viện." },
  actionLabel: { label: "Chữ trên nút", message: "Nhập chữ trên nút quảng cáo, tối đa 60 ký tự." },
  actionUrl: { label: "Liên kết", message: "Nhập đường dẫn trong website, liên kết https://, tel: hoặc mailto:." },
  scrollPercent: { label: "Mức cuộn trang", message: "Nhập số từ 30 đến 100." },
  delaySeconds: { label: "Thời gian chờ", message: "Nhập số giây từ 0 đến 300." },
  repeatDays: { label: "Thời gian không hiện lại", message: "Nhập số ngày từ 0 đến 365." },
  scope: { label: "Trang hiển thị", message: "Chọn phạm vi hiển thị." },
};

const layoutChoices: Array<{ layout: PromoLayout; label: string; detail: string; description: string; badge?: string }> = [
  { layout: "card", label: "Thẻ tiêu chuẩn", detail: "Ảnh phía trên", description: "Cân bằng ảnh, nội dung và nút; phù hợp đa số chiến dịch.", badge: "Khuyên dùng" },
  { layout: "split", label: "Chia đôi", detail: "Ảnh bên trái", description: "Ảnh cạnh nội dung trên máy tính, tự xếp dọc trên điện thoại." },
  { layout: "image", label: "Chỉ ảnh", detail: "Toàn bộ là ảnh", description: "Dùng ảnh đã thiết kế hoàn chỉnh; bấm vào ảnh để mở liên kết." },
  { layout: "compact", label: "Thông báo gọn", detail: "Không dùng ảnh", description: "Tải nhanh, tập trung vào thông điệp và một nút bấm." },
  { layout: "bar", label: "Thanh cuối màn hình", detail: "Sát cạnh dưới", description: "Không phủ toàn trang, không khóa cuộn và ít che nội dung." },
];

type Tab = "content" | "display";
const tabs: Array<{ value: Tab; label: string }> = [{ value: "content", label: "Nội dung" }, { value: "display", label: "Hiển thị" }];
const contentFields = new Set(["layout", "title", "description", "mediaId", "actionLabel", "actionUrl"]);
const tabOfField = (field: string): Tab => contentFields.has(field) ? "content" : "display";
const formId = "promotion-popup-editor-form";

function PromoLayoutChoice({ badge, checked, detail, label, layout, onChange }: { badge?: string; checked: boolean; detail: string; label: string; layout: PromoLayout; onChange: () => void }) {
  return <label className={checked ? "admin-consult-popup__layout-choice admin-consult-popup__layout-choice--active" : "admin-consult-popup__layout-choice"} data-layout={layout} data-testid={`promotion-layout-${layout}`}>
    <input checked={checked} name="promotion-layout" onChange={onChange} type="radio" value={layout} />
    <span aria-hidden="true" className="admin-consult-popup__layout-preview" data-testid={`promotion-preview-${layout}`}>
      <span className="admin-consult-popup__preview-toolbar"><i /><i /><i /></span>
      <span className="admin-consult-popup__preview-canvas">
        <span className="admin-consult-popup__preview-page"><i /><i /><i /></span>
        <span className="admin-consult-popup__preview-window">
          <i className="admin-consult-popup__preview-media" />
          <span className="admin-consult-popup__preview-content"><i /><i /><i className="admin-consult-popup__preview-action" /></span>
        </span>
      </span>
    </span>
    <span className="admin-consult-popup__layout-copy"><span><strong>{label}</strong>{badge ? <em>{badge}</em> : null}</span><span className="admin-consult-popup__layout-detail">{detail}</span></span>
  </label>;
}

type PromoEditor = ReturnType<typeof usePopupSettingEditor<PromotionPopupSettings>>;

function imageHintOf(layout: PromoLayout) {
  return layout === "image" ? "Chọn ảnh quảng cáo hoàn chỉnh có sẵn chữ. Ảnh giữ nguyên tỉ lệ." : layout === "split" ? "Bắt buộc có ảnh. Ưu tiên ảnh dọc hoặc vuông, chủ thể nằm giữa." : "Ưu tiên ảnh ngang 16:9. Có thể bỏ trống nếu chỉ muốn hiển thị chữ.";
}

function editorStatus(uploading: boolean, busy: boolean, isDirty: boolean) {
  return uploading ? "Đang tải ảnh lên…" : busy ? "Đang lưu…" : isDirty ? "Có thay đổi chưa lưu." : "Đã lưu.";
}

function PromoContentPanel({ form, hidden, locked, onUploadingChange, update, validation }: { form: PromotionPopupSettings; hidden: boolean; locked: boolean; onUploadingChange: (uploading: boolean) => void; update: PromoEditor["update"]; validation: PromoEditor["validation"] }) {
  const bannerOnly = form.layout === "image";
  const usesImage = form.layout === "card" || form.layout === "image" || form.layout === "split";
  const imageHint = imageHintOf(form.layout);
  const layoutDescription = layoutChoices.find((choice) => choice.layout === form.layout)?.description;
  return <div className="admin-consult-form__panel" hidden={hidden} role="tabpanel">
    <fieldset {...validation.props("layout")} className="admin-consult-popup__choice-field">
      <legend>Mẫu hiển thị</legend>
      <div className="admin-consult-popup__layout-choices">
        {layoutChoices.map((choice) => <PromoLayoutChoice {...choice} checked={form.layout === choice.layout} key={choice.layout} onChange={() => update("layout", choice.layout)} />)}
      </div>
      <p className="admin-help">{layoutDescription}</p>
      {validation.message("layout")}
    </fieldset>
    {usesImage ? <div className="admin-field" {...validation.props("mediaId")} tabIndex={-1}><MediaPicker disabled={locked} hint={imageHint} label="Ảnh quảng cáo" onChange={(mediaId) => update("mediaId", mediaId)} onUploadingChange={onUploadingChange} preview value={form.mediaId} />{validation.message("mediaId")}</div> : null}
    <AdminFormField error={validation.message("title")} hint={bannerOnly ? "Dùng làm mô tả cho trình đọc màn hình, không chèn lên ảnh." : undefined} id={validation.props("title").id} label={bannerOnly ? "Mô tả nội dung ảnh" : "Tiêu đề quảng cáo"} wide><input {...validation.props("title")} className="block w-full" maxLength={120} onChange={(event) => update("title", event.target.value)} value={form.title} /></AdminFormField>
    {bannerOnly ? null : <AdminFormField error={validation.message("description")} id={validation.props("description").id} label="Mô tả" wide><textarea {...validation.props("description")} className="block w-full" maxLength={400} onChange={(event) => update("description", event.target.value || null)} rows={3} value={form.description ?? ""} /></AdminFormField>}
    {bannerOnly ? null : <AdminFormField error={validation.message("actionLabel")} id={validation.props("actionLabel").id} label="Chữ trên nút" wide><input {...validation.props("actionLabel")} className="block w-full" maxLength={60} onChange={(event) => update("actionLabel", event.target.value || null)} placeholder="Xem chi tiết" value={form.actionLabel ?? ""} /></AdminFormField>}
    <AdminFormField error={validation.message("actionUrl")} hint="Dùng /contact cho trang trong website hoặc dán liên kết https:// của Zalo, Facebook…" id={validation.props("actionUrl").id} label="Mở liên kết" wide><input {...validation.props("actionUrl")} className="block w-full" maxLength={1000} onChange={(event) => update("actionUrl", event.target.value || null)} placeholder="/contact hoặc https://…" value={form.actionUrl ?? ""} /></AdminFormField>
  </div>;
}

function PromoEditorActions({ busy, isDirty, onRevert, uploading }: { busy: boolean; isDirty: boolean; onRevert: () => void; uploading: boolean }) {
  const status = editorStatus(uploading, busy, isDirty);
  return <AdminEditorActions>
    <p className={isDirty ? "admin-help admin-text-warning" : "admin-help"} role="status">{status}</p>
    {isDirty ? <AdminButton disabled={busy || uploading} onClick={onRevert} variant="secondary">Bỏ thay đổi</AdminButton> : null}
    <AdminButton disabled={busy || uploading || !isDirty} permission="settings.update" type="submit">{busy ? "Đang lưu…" : "Lưu thay đổi"}</AdminButton>
  </AdminEditorActions>;
}

export function PromotionPopupEditor({ initial, initialVersion, formEnabled }: { initial: PromotionPopupSettings | null; initialVersion: number; formEnabled: boolean }) {
  const [uploading, setUploading] = useState(false);
  const { value: form, saved, update, busy, locked, canUpdate, isDirty, save, discard, validation } = usePopupSettingEditor<PromotionPopupSettings>({
    endpoint: "/api/v1/admin/promotion-popup",
    responseKey: "promotion",
    schema: promotionPopupSchema,
    initial,
    fallback: defaultPromotionPopup,
    initialVersion,
    subject: "quảng cáo",
    formId: "promotion-popup",
    fields,
    pending: uploading,
  });
  const [tab, setTab] = useState<Tab>("content");
  const [device, setDevice] = useState<PreviewDevice>("desktop");
  const { confirm } = useAdminConfirm();
  useNavigationGuard(isDirty && !busy && !uploading);


  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    // Ô sai có thể nằm ở tab đang ẩn: mở tab đó trước để người dùng thấy lời nhắc.
    const parsed = promotionPopupSchema.safeParse(form);
    if (!parsed.success) flushSync(() => setTab(tabOfField(String(parsed.error.issues[0]?.path[0] ?? ""))));
    await save(event);
  }

  // Bấm tên mục trong khung báo lỗi: mở tab chứa ô đó trước khi khung đặt con trỏ vào.
  function openErrorTab(event: MouseEvent<HTMLDivElement>) {
    const href = (event.target as HTMLElement).closest("a")?.getAttribute("href");
    if (href) flushSync(() => setTab(tabOfField(href.replace("#promotion-popup-", ""))));
  }

  async function revert() {
    if (await confirm({ title: "Bỏ thay đổi chưa lưu?", message: "Quảng cáo sẽ trở về như bản đang dùng trên website.", confirmLabel: "Bỏ thay đổi", cancelLabel: "Tiếp tục sửa", tone: "danger" })) discard();
  }


  return <div className="admin-consult-popup admin-consult-form" data-testid="promotion-popup-editor">
    {!canUpdate ? <AdminNotice tone="info">Bạn chỉ có quyền xem cấu hình. Cần quyền sửa cài đặt để thay đổi.</AdminNotice> : null}
    <form className="admin-consult-form__layout" id={formId} noValidate onSubmit={(event) => void onSubmit(event)}>
      <div className="admin-consult-form__config">
        <PopupStatusSwitch checked={form.enabled} description={form.enabled ? "Hiện cho khách khi đạt điều kiện ở tab Hiển thị." : "Đang ẩn với khách. Nội dung vẫn được giữ nguyên."} disabled={locked} id="promotion-popup" label="Quảng cáo" onChange={(enabled) => update("enabled", enabled)} />
        <div onClickCapture={openErrorTab}>{validation.summary}</div>
        <div className="admin-consult-form__card">
          <AdminFilterTabs ariaLabel="Nhóm cấu hình quảng cáo" items={tabs} onValueChange={setTab} value={tab} />
          <fieldset className="admin-consult-form__fields" disabled={locked}>
            <legend className="sr-only">Thiết lập quảng cáo</legend>
            <PromoContentPanel form={form} hidden={tab !== "content"} locked={locked} onUploadingChange={setUploading} update={update} validation={validation} />
            <div className="admin-consult-form__panel" hidden={tab !== "display"} role="tabpanel">
              <PopupDisplayFields name="promotion" onChange={update} validation={validation} value={form} />
              <PopupSiblingNote siblingEnabled={formEnabled} siblingHref="/admin/consult-popup" siblingLabel="Biểu mẫu tư vấn" thisEnabled={saved.enabled} />
            </div>
          </fieldset>
        </div>
      </div>
      <aside aria-label="Xem trước quảng cáo" className="admin-consult-form__preview">
        <div className="admin-consult-form__preview-head">
          <h2>Xem trước</h2>
          <AdminFilterTabs ariaLabel="Thiết bị xem trước" items={previewDevices} onValueChange={setDevice} value={device} />
        </div>
        {form.enabled ? null : <p className="admin-help">Quảng cáo đang tắt nên khách chưa thấy.</p>}
        <PromotionPreview device={device} value={form} />
      </aside>
      <PromoEditorActions busy={busy} isDirty={isDirty} onRevert={() => void revert()} uploading={uploading} />
    </form>
  </div>;
}
