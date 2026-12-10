"use client";

import { adminApiError, readAdminJson } from "@/lib/admin-api";
import { useRef, useState, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { z } from "zod";
import { externalLinksSchema, maxOtherLinks, type ExternalLinks, type OtherLink } from "@iorder/shared/server/settings/external-links.contract";
import { expectedVersionSchema } from "@iorder/shared/server/shared/content-version";
import { AdminNotice, useAdminToast } from "./ui/admin-feedback";
import { AdminButton } from "./ui/admin-button";
import { AdminEditPanel, AdminSettingsSheet, useAdminEditPanel, type AdminSettingsGroup } from "./ui/admin-edit-panel";
import { useAdminPermissions } from "./ui/admin-permissions";
import { AdminFormField } from "./ui/admin-form-field";
import { useAdminFormValidation } from "./ui/use-admin-form-validation";
import { useUnsavedChanges } from "./ui/use-unsaved-changes";
import { useNavigationGuard } from "./ui/use-navigation-guard";

const fields = [
  ["appLogin", "Trang đăng nhập ứng dụng"], ["trial", "Trang đăng ký dùng thử"],
  ["facebook", "Facebook"], ["zalo", "Zalo"], ["youtube", "YouTube"],
  ["appStore", "Apple App Store"], ["googlePlay", "Google Play"],
] as const satisfies ReadonlyArray<readonly [Exclude<keyof ExternalLinks, "others">, string]>;
const emptyLinks: ExternalLinks = { appLogin: null, trial: null, facebook: null, zalo: null, youtube: null, appStore: null, googlePlay: null, others: [] };
const saveResponseSchema = z.object({ links: externalLinksSchema, version: expectedVersionSchema });
const fieldDefinitions = { ...Object.fromEntries(fields.map(([key, label]) => [key, { label, message: "Nhập URL đầy đủ hợp lệ (tối đa 1.000 ký tự) hoặc để trống." }])), others: { label: "Liên kết khác", message: `Mỗi liên kết cần tên (tối đa 60 ký tự) và URL đầy đủ hợp lệ, tối đa ${maxOtherLinks} liên kết.` } } as Record<keyof ExternalLinks, { label: string; message: string }>;

export function ExternalLinksEditor({ initial, initialVersion }: { initial: ExternalLinks | null; initialVersion: number }) {
  const version = useRef(initialVersion);
  const { can } = useAdminPermissions();
  const canUpdate = can("settings.update");
  const [links, setLinks] = useState<ExternalLinks>(() => ({ ...emptyLinks, ...initial }));
  const { isDirty, markSaved, getSavedValue } = useUnsavedChanges(links);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const [message, setMessage] = useState("");
  const { show: showToast } = useAdminToast();
  const validation = useAdminFormValidation("external-links", fieldDefinitions);
  useNavigationGuard(busy, () => showToast("Đang lưu liên kết. Vui lòng chờ trước khi rời trang.", "info"));
  const updateOther = (index: number, patch: Partial<OtherLink>) => setLinks((current) => ({ ...current, others: current.others.map((link, position) => position === index ? { ...link, ...patch } : link) }));
  const discard = () => { setLinks(getSavedValue()); setMessage(""); validation.reset(); };
  const panel = useAdminEditPanel({ busy, dirty: isDirty, discard });

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current || !canUpdate || !isDirty) return;
    setMessage("");
    // Dòng liên kết khác để trống cả tên lẫn địa chỉ thì bỏ qua; dòng điền dở sẽ báo lỗi ở bước kiểm tra.
    const others = links.others.map((link) => ({ label: link.label.trim(), url: link.url.trim() })).filter((link) => link.label || link.url);
    const values = { ...Object.fromEntries(fields.map(([key]) => [key, links[key]?.trim() || null])), others };
    const parsed = externalLinksSchema.safeParse(values);
    if (!parsed.success) { validation.report(parsed.error.issues); return; }
    validation.reset();
    saving.current = true;
    setBusy(true);
    try {
      const response = await fetch("/api/v1/admin/external-links", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ values: parsed.data, expectedVersion: version.current }) });
      const body: unknown = await readAdminJson(response);
      if (!response.ok) throw adminApiError(body, "Không thể lưu liên kết ngoài.");
      const saved = saveResponseSchema.safeParse(body);
      if (!saved.success) throw new Error("Phản hồi lưu liên kết không hợp lệ. Hãy tải lại để kiểm tra trước khi lưu tiếp.");
      version.current = saved.data.version;
      setLinks(saved.data.links);
      markSaved(saved.data.links);
      showToast("Đã cập nhật liên kết ngoài trên website.", "success");
      panel.finish();
    } catch (error) {
      const notice = error instanceof Error ? error.message : "Không kết nối được máy chủ.";
      setMessage(notice); showToast(notice, "error");
    } finally { saving.current = false; setBusy(false); }
  }

  const saved = getSavedValue();
  const link = (url: string) => <a className="admin-link" href={url} rel="noreferrer" target="_blank">{url}</a>;
  const row = (key: (typeof fields)[number][0]) => {
    const url = saved[key];
    return { field: validation.props(key).id, label: fields.find(([name]) => name === key)![1], value: url ? link(url) : null, empty: "Chưa nhập, website đang ẩn nút này" };
  };
  const groups: AdminSettingsGroup[] = [
    { title: "Ứng dụng", description: "Nút đăng nhập và dùng thử trên website.", rows: [row("appLogin"), row("trial")] },
    { title: "Mạng xã hội", description: "Biểu tượng mạng xã hội ở chân trang.", rows: [row("facebook"), row("zalo"), row("youtube"), ...saved.others.map((other) => ({ field: validation.props("others").id, label: other.label, value: link(other.url) }))] },
    { title: "Tải ứng dụng", description: "Liên kết tải ứng dụng iOrder cho điện thoại.", rows: [row("appStore"), row("googlePlay")] },
  ];

  return <div className="grid gap-4">
    {!canUpdate ? <AdminNotice tone="info">Bạn chỉ có quyền xem cấu hình. Cần quyền sửa cài đặt để thay đổi.</AdminNotice> : null}
    <AdminSettingsSheet canEdit={canUpdate} groups={groups} id="external-links" onEdit={panel.open} />
    <AdminEditPanel busy={busy} canUpdate={canUpdate} dirty={isDirty} id="external-links-editor" isOpen={panel.isOpen} note="Để trống ô nào thì website ẩn nút tương ứng. Chưa đăng cho tới khi bấm “Lưu liên kết”." onCancel={() => void panel.cancel()} onSubmit={save} saveLabel="Lưu liên kết" title="Liên kết & Mạng xã hội">
      {validation.summary}
      {message ? <AdminNotice tone="error">{message}</AdminNotice> : null}
      <fieldset className="grid gap-4" disabled={busy || !canUpdate}>
        {fields.map(([key, label]) => <AdminFormField error={validation.message(key)} id={validation.props(key).id} key={key} label={label}>
          <input {...validation.props(key)} className="block w-full" onChange={event => setLinks(current => ({ ...current, [key]: event.target.value || null }))} placeholder="https://…" type="url" value={links[key] ?? ""} />
        </AdminFormField>)}
        <section aria-labelledby="external-links-others-title" className="grid gap-3" {...validation.props("others")} tabIndex={-1}>
          <div><h3 className="m-0 text-base font-semibold" id="external-links-others-title">Liên kết khác</h3><p className="admin-help">TikTok, Instagram, Zalo OA… Hiện cạnh biểu tượng mạng xã hội ở chân trang (khi bật “Mạng xã hội” ở Chân trang website). Tối đa {maxOtherLinks} liên kết.</p></div>
          {links.others.map((link, index) => <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] sm:items-center" key={index}>
            <input aria-label={`Tên liên kết khác ${index + 1}`} className="block w-full" maxLength={60} onChange={(event) => updateOther(index, { label: event.target.value })} placeholder="Tên, ví dụ TikTok" value={link.label} />
            <input aria-label={`Địa chỉ liên kết khác ${index + 1}`} className="block w-full" onChange={(event) => updateOther(index, { url: event.target.value })} placeholder="https://…" type="url" value={link.url} />
            <AdminButton aria-label={`Xóa liên kết khác ${index + 1}`} onClick={() => setLinks((current) => ({ ...current, others: current.others.filter((_, position) => position !== index) }))} variant="secondary">Xóa</AdminButton>
          </div>)}
          {validation.message("others")}
          <div><AdminButton disabled={links.others.length >= maxOtherLinks} leadingIcon={<Plus aria-hidden="true" size={16} />} onClick={() => setLinks((current) => ({ ...current, others: [...current.others, { label: "", url: "" }] }))} variant="secondary">Thêm liên kết</AdminButton></div>
        </section>
      </fieldset>
    </AdminEditPanel>
  </div>;
}
