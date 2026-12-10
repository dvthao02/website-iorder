"use client";

import Link from "next/link";
import { useState, type FormEvent, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import { consultFormSchema, defaultConsultForm, type ConsultFormSettings } from "@iorder/shared/server/settings/consult-popup.contract";
import { PopupDisplayFields, PopupSiblingNote, PopupStatusSwitch } from "./popup-display-fields";
import { ConsultFormPreview, previewDevices, type PreviewDevice } from "./popup-preview";
import { usePopupSettingEditor } from "./use-popup-setting-editor";
import { AdminButton } from "./ui/admin-button";
import { useAdminConfirm } from "./ui/admin-confirm-dialog";
import { AdminEditorActions } from "./ui/admin-editor-actions";
import { AdminNotice } from "./ui/admin-feedback";
import { AdminFilterTabs } from "./ui/admin-filter-tabs";
import { AdminFormField } from "./ui/admin-form-field";
import { AdminHelpTip } from "./ui/admin-help-tip";
import { AdminListEditor } from "./ui/admin-list-editor";
import { useAdminPermissions } from "./ui/admin-permissions";
import { useNavigationGuard } from "./ui/use-navigation-guard";

const fields: Record<keyof ConsultFormSettings, { label: string; message: string }> = {
  enabled: { label: "Trạng thái", message: "Chọn trạng thái biểu mẫu." },
  title: { label: "Tiêu đề", message: "Nhập tiêu đề biểu mẫu, tối đa 120 ký tự." },
  description: { label: "Mô tả", message: "Mô tả biểu mẫu tối đa 400 ký tự." },
  submitLabel: { label: "Chữ trên nút gửi", message: "Nhập chữ trên nút gửi, tối đa 60 ký tự." },
  needOptions: { label: "Nhu cầu khách có thể chọn", message: "Mỗi lựa chọn tối đa 120 ký tự, tối đa 10 lựa chọn." },
  scrollPercent: { label: "Mức cuộn trang", message: "Nhập số từ 30 đến 100." },
  delaySeconds: { label: "Thời gian chờ", message: "Nhập số giây từ 0 đến 300." },
  repeatDays: { label: "Thời gian không hiện lại", message: "Nhập số ngày từ 0 đến 365." },
  scope: { label: "Trang hiển thị", message: "Chọn phạm vi hiển thị." },
};

type Tab = "content" | "display" | "after";
const tabs: Array<{ value: Tab; label: string }> = [{ value: "content", label: "Nội dung" }, { value: "display", label: "Hiển thị" }, { value: "after", label: "Sau khi gửi" }];
const contentFields = new Set(["title", "description", "submitLabel", "needOptions"]);
const tabOfField = (field: string): Tab => contentFields.has(field) ? "content" : "display";
const formId = "consult-form-editor-form";

export function ConsultFormEditor({ initial, initialVersion, promotionEnabled }: { initial: ConsultFormSettings | null; initialVersion: number; promotionEnabled: boolean }) {
  const prepare = (value: ConsultFormSettings) => ({ ...value, needOptions: value.needOptions.map((option) => option.trim()).filter(Boolean) });
  const { value: form, saved, update, timingMode, setTimingMode, busy, locked, canUpdate, isDirty, save, discard, validation } = usePopupSettingEditor<ConsultFormSettings>({
    endpoint: "/api/v1/admin/consult-form",
    responseKey: "form",
    schema: consultFormSchema,
    initial,
    fallback: defaultConsultForm,
    initialVersion,
    subject: "biểu mẫu tư vấn",
    formId: "consult-form",
    fields,
    prepare,
  });
  const [tab, setTab] = useState<Tab>("content");
  const [device, setDevice] = useState<PreviewDevice>("desktop");
  const { confirm } = useAdminConfirm();
  const { canOpenPath } = useAdminPermissions();
  useNavigationGuard(isDirty && !busy);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    // Ô sai có thể nằm ở tab đang ẩn: mở tab đó trước để người dùng thấy lời nhắc.
    const parsed = consultFormSchema.safeParse(prepare(form));
    if (!parsed.success) flushSync(() => setTab(tabOfField(String(parsed.error.issues[0]?.path[0] ?? ""))));
    await save(event);
  }

  // Bấm tên mục trong khung báo lỗi: mở tab chứa ô đó trước khi khung đặt con trỏ vào.
  function openErrorTab(event: MouseEvent<HTMLDivElement>) {
    const href = (event.target as HTMLElement).closest("a")?.getAttribute("href");
    if (href) flushSync(() => setTab(tabOfField(href.replace("#consult-form-", ""))));
  }

  async function revert() {
    if (await confirm({ title: "Bỏ thay đổi chưa lưu?", message: "Biểu mẫu sẽ trở về như bản đang dùng trên website.", confirmLabel: "Bỏ thay đổi", cancelLabel: "Tiếp tục sửa", tone: "danger" })) discard();
  }

  const status = busy ? "Đang lưu…" : isDirty ? "Có thay đổi chưa lưu." : "Đã lưu.";

  return <div className="admin-consult-popup admin-consult-form" data-testid="consult-form-editor">
    {!canUpdate ? <AdminNotice tone="info">Bạn chỉ có quyền xem cấu hình. Cần quyền sửa cài đặt để thay đổi.</AdminNotice> : null}
    <form className="admin-consult-form__layout" id={formId} noValidate onSubmit={(event) => void onSubmit(event)}>
      <div className="admin-consult-form__config">
        <PopupStatusSwitch checked={form.enabled} description={form.enabled ? "Hiện cho khách khi đạt điều kiện ở tab Hiển thị." : "Đang ẩn với khách. Nội dung vẫn được giữ nguyên."} disabled={locked} id="consult-form" label="Biểu mẫu tư vấn" onChange={(enabled) => update("enabled", enabled)} />
        <div onClickCapture={openErrorTab}>{validation.summary}</div>
        <div className="admin-consult-form__card">
          <AdminFilterTabs ariaLabel="Nhóm cấu hình biểu mẫu" items={tabs} onValueChange={setTab} value={tab} />
          <fieldset className="admin-consult-form__fields" disabled={locked}>
            <legend className="sr-only">Thiết lập biểu mẫu tư vấn</legend>
            <div className="admin-consult-form__panel" hidden={tab !== "content"} role="tabpanel">
              <AdminFormField error={validation.message("title")} id={validation.props("title").id} label="Tiêu đề" wide><input {...validation.props("title")} className="block w-full" maxLength={120} onChange={(event) => update("title", event.target.value)} value={form.title} /></AdminFormField>
              <AdminFormField error={validation.message("description")} id={validation.props("description").id} label="Mô tả" wide><textarea {...validation.props("description")} className="block w-full" maxLength={400} onChange={(event) => update("description", event.target.value || null)} rows={3} value={form.description ?? ""} /></AdminFormField>
              <AdminFormField error={validation.message("submitLabel")} id={validation.props("submitLabel").id} label="Chữ trên nút gửi" wide><input {...validation.props("submitLabel")} className="block w-full" maxLength={60} onChange={(event) => update("submitLabel", event.target.value)} value={form.submitLabel} /></AdminFormField>
              <div className="admin-field" {...validation.props("needOptions")} tabIndex={-1}>
                <span className="admin-label-row"><span className="admin-consult-popup__field-label">Nhu cầu khách có thể chọn</span><AdminHelpTip label="Giải thích danh sách nhu cầu">Họ tên và số điện thoại luôn có. Để trống danh sách nếu không cần hỏi nhu cầu.</AdminHelpTip></span>
                <AdminListEditor addLabel="Thêm nhu cầu" itemLabel="Nhu cầu" items={form.needOptions} maxItems={10} maxLength={120} onChange={(needOptions) => update("needOptions", needOptions)} placeholder="Ví dụ: Phần mềm bán hàng" />
                {validation.message("needOptions")}
              </div>
            </div>
            <div className="admin-consult-form__panel" hidden={tab !== "display"} role="tabpanel">
              <PopupDisplayFields name="consult-form" onChange={update} setTimingMode={setTimingMode} timingMode={timingMode} validation={validation} value={form} />
              <PopupSiblingNote siblingEnabled={promotionEnabled} siblingHref="/admin/promotion-popup" siblingLabel="Quảng cáo" thisEnabled={saved.enabled} />
            </div>
            <div className="admin-consult-form__panel" hidden={tab !== "after"} role="tabpanel">
              <dl className="admin-consult-form__after">
                <div><dt>Khách thấy</dt><dd>Lời cảm ơn như ở khung xem trước. Đây là câu có sẵn của website.</dd></div>
                <div><dt>Thông tin khách để lại</dt><dd>Vào mục {canOpenPath("/admin/leads") ? <Link className="admin-link" href="/admin/leads">Khách hàng tiềm năng</Link> : "Khách hàng tiềm năng"}.</dd></div>
                <div><dt>Báo cho bạn</dt><dd>Gửi email khi đã kết nối {canOpenPath("/admin/integrations/gmail") ? <Link className="admin-link" href="/admin/integrations/gmail">Gmail báo liên hệ</Link> : "Gmail báo liên hệ"}.</dd></div>
                <div><dt>Hiện lại biểu mẫu</dt><dd>Khách đã gửi sẽ không thấy lại trong 30 ngày.</dd></div>
              </dl>
            </div>
          </fieldset>
        </div>
      </div>
      <aside aria-label="Xem trước biểu mẫu" className="admin-consult-form__preview">
        <div className="admin-consult-form__preview-head">
          <h2>Xem trước{tab === "after" ? " sau khi gửi" : ""}</h2>
          <AdminFilterTabs ariaLabel="Thiết bị xem trước" items={previewDevices} onValueChange={setDevice} value={device} />
        </div>
        {form.enabled ? null : <p className="admin-help">Biểu mẫu đang tắt nên khách chưa thấy.</p>}
        <ConsultFormPreview device={device} submitted={tab === "after"} value={form} />
      </aside>
      <AdminEditorActions>
        <p className={isDirty ? "admin-help admin-text-warning" : "admin-help"} role="status">{status}</p>
        {isDirty ? <AdminButton disabled={busy} onClick={() => void revert()} variant="secondary">Bỏ thay đổi</AdminButton> : null}
        <AdminButton disabled={busy || !isDirty} permission="settings.update" type="submit">{busy ? "Đang lưu…" : "Lưu thay đổi"}</AdminButton>
      </AdminEditorActions>
    </form>
  </div>;
}
