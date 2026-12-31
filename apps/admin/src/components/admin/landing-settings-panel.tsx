"use client";

import { Save, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { landingNotFoundModeSchema, landingSettingsSchema, type LandingNotFoundMode, type LandingSiteDetail } from "@iorder/shared/server/landing-sites/landing-sites.contract";
import { requestAdminJson } from "@/lib/admin-api";
import { LandingSection } from "./landing-section";
import { AdminButton } from "./ui/admin-button";
import { AdminFormField } from "./ui/admin-form-field";
import { AdminInput } from "./ui/admin-input";
import { useAdminPermissions } from "./ui/admin-permissions";
import { AdminSelect } from "./ui/admin-select";
import { AdminSwitch } from "./ui/admin-switch";
import { AdminTypedConfirmDialog } from "./ui/admin-typed-confirm-dialog";
import { useAdminFormValidation } from "./ui/use-admin-form-validation";
import { useUnsavedChanges } from "./ui/use-unsaved-changes";
import { landingApi, landingSettingsOf, useLandingAction } from "./use-landing-action";

const notFoundLabels: Record<LandingNotFoundMode, string> = {
  not_found: "Báo không tìm thấy (dùng 404.html nếu có)",
  spa: "Mở index.html (ứng dụng một trang: React, Vue…)",
  iorder: "Chuyển về trang chủ iOrder",
};

export function LandingSettingsPanel({ site }: { site: LandingSiteDetail }) {
  const router = useRouter();
  const { can, isSuperAdmin } = useAdminPermissions();
  const { busy, run } = useLandingAction();
  const saved = { name: site.name, isEnabled: site.isEnabled, notFoundMode: site.notFoundMode };
  const [form, setForm] = useState(saved);
  const [deleting, setDeleting] = useState(false);
  const { isDirty, markSaved } = useUnsavedChanges(form, saved);
  const validation = useAdminFormValidation("landing-settings", { name: { label: "Tên landing page", message: "Nhập tên landing page, tối đa 120 ký tự." } });
  const disabled = Boolean(busy) || !can("settings.update");
  const published = site.liveReleaseNumber !== null;

  async function save(event: FormEvent) {
    event.preventDefault();
    const parsed = landingSettingsSchema.safeParse({ ...landingSettingsOf(site), ...form });
    if (!parsed.success) { validation.report(parsed.error.issues); return; }
    validation.reset();
    await run("save", async () => { await requestAdminJson(landingApi(site.id), "PUT", { expectedVersion: site.version, values: parsed.data }, "Không lưu được cài đặt."); markSaved(); return "Đã lưu cài đặt landing page."; });
  }
  const remove = () => run("delete", async () => {
    await requestAdminJson(landingApi(site.id), "DELETE", { expectedVersion: site.version }, "Không xóa được landing page.");
    router.replace("/admin/landing-sites");
    return `Đã xóa landing page ${site.name}.`;
  });

  return <LandingSection description={isSuperAdmin ? "Bật, tắt, đổi tên, trang không tìm thấy, xóa." : "Bật, tắt, đổi tên, trang không tìm thấy."} id="landing-settings-section" title="Cài đặt khác">
      <form noValidate onSubmit={save}>
        {validation.summary}
        <AdminSwitch checked={form.isEnabled} description={published ? "Tắt thì tên miền ngừng hiện landing page và các đường dẫn vào từ website iOrder ngừng chuyển." : "Tự bật khi đưa mã nguồn lên mạng lần đầu."} disabled={disabled || (!published && !form.isEnabled)} label="Cho khách truy cập" onChange={(isEnabled) => setForm({ ...form, isEnabled })} />
        <div className="admin-form-grid admin-landing-spaced">
          <AdminFormField error={validation.message("name")} id="landing-settings-name" label="Tên landing page"><AdminInput {...validation.props("name")} disabled={disabled} maxLength={120} onChange={(event) => setForm({ ...form, name: event.target.value })} value={form.name} /></AdminFormField>
          <AdminFormField id="landing-not-found" label="Khi khách mở đường dẫn không có"><AdminSelect disabled={disabled} id="landing-not-found" onChange={(event) => setForm({ ...form, notFoundMode: landingNotFoundModeSchema.parse(event.target.value) })} value={form.notFoundMode}>{landingNotFoundModeSchema.options.map((mode) => <option key={mode} value={mode}>{notFoundLabels[mode]}</option>)}</AdminSelect></AdminFormField>
        </div>
        <div className="admin-landing-actions"><AdminButton disabled={disabled || !isDirty} leadingIcon={<Save aria-hidden="true" size={16} />} type="submit">{busy === "save" ? "Đang lưu…" : "Lưu cài đặt"}</AdminButton></div>
      </form>
    {isSuperAdmin ? <section className="admin-landing-block">
      <header><p>{site.isEnabled ? "Muốn xóa landing page thì tắt và lưu trước." : "Xóa cả mã nguồn, mọi phiên bản và cài đặt tên miền. Không khôi phục được trong CMS."}</p>
        <AdminButton disabled={Boolean(busy) || site.isEnabled || isDirty} leadingIcon={<Trash2 aria-hidden="true" size={14} />} onClick={() => setDeleting(true)} size="sm" variant="danger">Xóa landing page</AdminButton></header>
    </section> : null}
    {deleting ? <AdminTypedConfirmDialog busy={Boolean(busy)} confirmLabel="Xóa vĩnh viễn" onClose={() => setDeleting(false)} onConfirm={() => void remove()} title={`Xóa landing page ${site.name}?`} word={site.code}><p>Mã nguồn, mọi phiên bản và cài đặt tên miền sẽ mất, không khôi phục được trong CMS.</p></AdminTypedConfirmDialog> : null}
  </LandingSection>;
}
