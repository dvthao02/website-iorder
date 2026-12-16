"use client";

import { useRef, useState, type FormEvent } from "react";
import { z } from "zod";

import { requestAdminJson } from "@/lib/admin-api";
import type { NavigationTarget } from "@iorder/shared/server/navigation/navigation.contract";
import { branchSiteFrameSchema, type BranchSiteFrame } from "@iorder/shared/server/settings/branch-site-frame.contract";
import { branchSiteConfig, type BranchSiteId } from "@iorder/shared/server/shared/branch-site-paths";
import { expectedVersionSchema } from "@iorder/shared/server/shared/content-version";
import { MediaPicker } from "./media-picker";
import { useAdminToast } from "./ui/admin-feedback";
import { AdminFormField } from "./ui/admin-form-field";
import { AdminInput } from "./ui/admin-input";
import { AdminLinkField } from "./ui/admin-link-field";
import { useAdminPermissions } from "./ui/admin-permissions";
import { AdminSwitch } from "./ui/admin-switch";
import { useAdminFormValidation } from "./ui/use-admin-form-validation";
import { useNavigationGuard } from "./ui/use-navigation-guard";
import { useUnsavedChanges } from "./ui/use-unsaved-changes";

/**
 * Sửa khung website nhánh (thương hiệu, ô logo iOrder, nút nổi bật, chân trang, mạng xã hội). Dùng chung cho màn Giao diện & điều hướng của
 * nhánh (`branch-site-manager.tsx`) và khung sửa nhanh ngay trong trình soạn trang (`branch-region-editor.tsx`): cùng trường, cùng kiểm tra, cùng lưu.
 */

export const saveResponseSchema = z.object({ frame: branchSiteFrameSchema, version: expectedVersionSchema });

export const branchFrameFields = {
  brandName: { label: "Tên thương hiệu", message: "Nhập tên từ 1 đến 80 ký tự." },
  logoMediaId: { label: "Logo", message: "Chọn logo hợp lệ từ thư viện." },
  parentLogoMediaId: { label: "Logo iOrder", message: "Chọn logo hợp lệ từ thư viện." },
  faviconMediaId: { label: "Biểu tượng tab", message: "Chọn biểu tượng hợp lệ từ thư viện." },
  facebookUrl: { label: "Facebook", message: "Nhập URL http(s) hoặc để trống để dùng của website chính." },
  zaloUrl: { label: "Zalo", message: "Nhập URL http(s) hoặc để trống để dùng của website chính." },
  youtubeUrl: { label: "YouTube", message: "Nhập URL http(s) hoặc để trống để dùng của website chính." },
  description: { label: "Mô tả ngắn", message: "Mô tả không vượt quá 500 ký tự." },
  hotline: { label: "Hotline", message: "Hotline không vượt quá 60 ký tự." },
  email: { label: "Email", message: "Nhập email hợp lệ hoặc để trống." },
  ctaLabel: { label: "Chữ trên nút", message: "Chữ trên nút không vượt quá 40 ký tự." },
  ctaUrl: { label: "Liên kết của nút", message: "Nhập đường dẫn nội bộ (vd. /ev/lien-he) hoặc URL đầy đủ." },
  backLabel: { label: "Chữ liên kết về iOrder", message: "Nhập từ 1 đến 60 ký tự." },
  backUrl: { label: "Liên kết về iOrder", message: "Nhập đường dẫn nội bộ (/) hoặc URL đầy đủ." },
  copyrightName: { label: "Tên chủ sở hữu bản quyền", message: "Nhập tên từ 1 đến 180 ký tự." },
} as const;
export type BranchFrameFieldKey = keyof typeof branchFrameFields;

/** Giao diện & điều hướng của nhánh chia hai phần như website chính: Header (thương hiệu, ô logo iOrder, nút nổi, menu đầu trang) | Footer. */
export type BranchAppearancePart = "header" | "footer";

// Mỗi phần chỉ sửa và lưu đúng các trường của mình: lưu Header không đụng tới Footer và ngược lại (phần kia lấy nguyên giá trị đã lưu). Tên thương hiệu nằm ở Header nhưng cũng hiện ở chân trang.
export const branchGroupPart: Record<string, BranchAppearancePart> = { brand: "header", parent: "header", cta: "header", footer: "footer", social: "footer" };
export const branchGroupLabels: Record<string, string> = { brand: "Thương hiệu", parent: "Ô logo iOrder và liên kết về iOrder", cta: "Nút nổi bật", footer: "Chân trang", social: "Mạng xã hội & nút nổi" };
const partKeys = {
  header: ["brandName", "logoMediaId", "faviconMediaId", "ctaLabel", "ctaUrl", "backLabel", "backUrl", "showParentLogo", "parentLogoMediaId"],
  footer: ["description", "hotline", "email", "copyrightName", "facebookUrl", "zaloUrl", "youtubeUrl", "showFloatingActions"],
} as const satisfies Record<BranchAppearancePart, ReadonlyArray<keyof BranchSiteFrame>>;

export function useBranchFrameForm({ siteId, part, initial, initialVersion }: { siteId: BranchSiteId; part: BranchAppearancePart; initial: BranchSiteFrame; initialVersion: number }) {
  const site = branchSiteConfig(siteId);
  const version = useRef(initialVersion);
  const saving = useRef(false);
  const { can } = useAdminPermissions();
  const canUpdate = can("settings.update");
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const { isDirty, markSaved, getSavedValue } = useUnsavedChanges(form);
  const { show } = useAdminToast();
  const validation = useAdminFormValidation<BranchFrameFieldKey>(`branch-site-${siteId}-${part}`, branchFrameFields);
  useNavigationGuard(isDirty || busy, () => show(busy ? `Đang lưu cài đặt website ${site.name}. Vui lòng chờ trước khi rời trang.` : `Bạn có thay đổi chưa lưu ở Website ${site.name}.`, "warning"));

  const update = <Key extends keyof BranchSiteFrame>(key: Key, value: BranchSiteFrame[Key]) => setForm((current) => ({ ...current, [key]: value }));
  const locked = busy || !canUpdate;
  const discard = () => { setForm(getSavedValue()); validation.reset(); };

  async function save(event: FormEvent<HTMLFormElement>, onSaved?: (frame: BranchSiteFrame) => void) {
    event.preventDefault();
    if (saving.current || locked || uploading || !isDirty) return;
    const text = (value: string | null) => value?.trim() || null;
    // Chỉ lấy trường của phần đang sửa đè lên giá trị đã lưu; trường của phần kia giữ nguyên.
    const mine = Object.fromEntries(partKeys[part].map((key) => [key, form[key]]));
    const prepared = { ...getSavedValue(), ...mine, ...(part === "header" ? { brandName: form.brandName.trim(), ctaLabel: text(form.ctaLabel), ctaUrl: text(form.ctaUrl), backLabel: form.backLabel.trim(), backUrl: form.backUrl.trim() } : { description: text(form.description), hotline: text(form.hotline), email: text(form.email), facebookUrl: text(form.facebookUrl), zaloUrl: text(form.zaloUrl), youtubeUrl: text(form.youtubeUrl), copyrightName: form.copyrightName.trim() }) };
    const parsed = branchSiteFrameSchema.safeParse(prepared);
    if (!parsed.success) { validation.report(parsed.error.issues); return; }
    validation.reset(); saving.current = true; setBusy(true);
    try {
      const body = await requestAdminJson(`/api/v1/admin/branch-sites/${siteId}/frame`, "PUT", { values: parsed.data, expectedVersion: version.current }, `Không thể lưu cài đặt website ${site.name}.`);
      const saved = saveResponseSchema.safeParse(body);
      if (!saved.success) throw new Error("Phản hồi lưu không hợp lệ. Hãy tải lại trang trước khi lưu tiếp.");
      version.current = saved.data.version; setForm(saved.data.frame); markSaved(saved.data.frame);
      show(`Đã cập nhật ${part === "header" ? "Header" : "Footer"} website ${site.name}.`, "success");
      onSaved?.(saved.data.frame);
    } catch (error) {
      show(error instanceof Error ? error.message : "Không kết nối được máy chủ.", "error");
    } finally { saving.current = false; setBusy(false); }
  }

  return { site, form, update, busy, uploading, setUploading, isDirty, locked, canUpdate, validation, getSavedValue, save, discard };
}

type BranchFrameFormState = ReturnType<typeof useBranchFrameForm>;

/**
 * Các ô nhập của khung nhánh theo nhóm. `showGroup` chọn nhóm nào hiện; `withTitles` thêm tiêu đề nhóm (khi hiện nhiều nhóm một lúc).
 */
export function BranchFrameFields({ state, showGroup, targets, withTitles }: { state: BranchFrameFormState; showGroup: (group: string) => boolean; targets: NavigationTarget[]; withTitles: boolean }) {
  const { site, form, update, validation, locked, setUploading } = state;
  const fields = branchFrameFields;
  const input = (key: Exclude<BranchFrameFieldKey, "parentLogoMediaId" | "logoMediaId" | "faviconMediaId" | "description" | "ctaUrl" | "backUrl">, options: { placeholder?: string; type?: string; maxLength?: number; hint?: string; wide?: boolean } = {}) => <AdminFormField error={validation.message(key)} hint={options.hint} id={validation.props(key).id} label={fields[key].label} wide={options.wide}>
    <AdminInput {...validation.props(key)} maxLength={options.maxLength} onChange={(event) => update(key, event.target.value)} placeholder={options.placeholder} type={options.type ?? "text"} value={form[key] ?? ""} />
  </AdminFormField>;
  const link = (key: "ctaUrl" | "backUrl", options: { placeholder?: string; hint?: string; shortcuts?: ReadonlyArray<{ label: string; url: string }> }) => <AdminLinkField error={validation.message(key)} hint={options.hint} inputProps={validation.props(key)} label={fields[key].label} onChange={(value) => update(key, value)} placeholder={options.placeholder} shortcuts={options.shortcuts} targets={targets} value={form[key] ?? ""} />;
  const title = (group: string) => withTitles ? <h3 className="admin-edit-group__title">{branchGroupLabels[group]}</h3> : null;

  return <fieldset className="grid gap-4" disabled={locked}>
    {showGroup("brand") ? <section className="admin-edit-group">
      {title("brand")}
      {input("brandName", { maxLength: 80, placeholder: site.name })}
      <div {...validation.props("logoMediaId")} tabIndex={-1}>
        <MediaPicker disabled={locked} hint={`Hiện ở đầu và cuối website ${site.shortName}. Nên dùng PNG hoặc WebP nền trong suốt.`} label={`Logo ${site.name}`} onChange={(logoMediaId) => update("logoMediaId", logoMediaId)} onUploadingChange={setUploading} value={form.logoMediaId} />
        {validation.message("logoMediaId")}
      </div>
      <div {...validation.props("faviconMediaId")} tabIndex={-1}>
        <MediaPicker disabled={locked} hint="Hiện trên tab trình duyệt của website nhánh. Nên dùng ảnh vuông (PNG hoặc ICO, từ 48 px). Để trống thì dùng biểu tượng của website chính." label={`Biểu tượng tab ${site.name}`} onChange={(faviconMediaId) => update("faviconMediaId", faviconMediaId)} onUploadingChange={setUploading} value={form.faviconMediaId} />
        {validation.message("faviconMediaId")}
      </div>
    </section> : null}
    {showGroup("parent") ? <section className="admin-edit-group">
      {title("parent")}
      <AdminSwitch checked={form.showParentLogo} description={`Ô logo iOrder đứng trước tên ${site.shortName} ở đầu trang, bấm vào quay về website chính (liên kết về iOrder ở trên).`} id="branch-show-parent-logo" label="Hiện ô logo iOrder ở đầu trang" onChange={(value) => update("showParentLogo", value)} />
      {form.showParentLogo ? <div {...validation.props("parentLogoMediaId")} tabIndex={-1}>
        <MediaPicker disabled={locked} hint="Để trống thì dùng logo ở Cài đặt website › Thông tin website. Hiện cao khoảng 28 px." label="Logo iOrder (tùy chọn)" onChange={(parentLogoMediaId) => update("parentLogoMediaId", parentLogoMediaId)} onUploadingChange={setUploading} value={form.parentLogoMediaId} />
        {validation.message("parentLogoMediaId")}
      </div> : null}
      {input("backLabel", { maxLength: 60, placeholder: "Về iOrder" })}
      {link("backUrl", { placeholder: "/", hint: "Liên kết quay về website chính; / là trang chủ iOrder.", shortcuts: [{ label: "Trang chủ iOrder", url: "/" }] })}
    </section> : null}
    {showGroup("cta") ? <section className="admin-edit-group">
      {title("cta")}
      {input("ctaLabel", { maxLength: 40, placeholder: "Nhận báo giá", hint: "Để trống thì header không có nút." })}
      {link("ctaUrl", { placeholder: `${site.path}/lien-he`, hint: "Chọn trang đã xuất bản, nhập đường dẫn, số điện thoại hoặc email. Trang nội bộ tự đổi theo khi trang đổi đường dẫn.", shortcuts: [{ label: `Trang chủ ${site.shortName}`, url: site.path }, ...(site.hasProducts ? [{ label: "Sản phẩm", url: `${site.path}/products` }] : [])] })}
    </section> : null}
    {showGroup("footer") ? <section className="admin-edit-group">
      {title("footer")}
      <AdminFormField error={validation.message("description")} hint="Một hai câu giới thiệu dưới logo ở chân trang." id={validation.props("description").id} label={fields.description.label} wide>
        <textarea {...validation.props("description")} className="block w-full" maxLength={500} onChange={(event) => update("description", event.target.value || null)} rows={3} value={form.description ?? ""} />
      </AdminFormField>
      {input("hotline", { maxLength: 60, hint: "Để trống thì dùng hotline của doanh nghiệp." })}
      {input("email", { type: "email", hint: "Để trống thì dùng email của doanh nghiệp." })}
      {input("copyrightName", { maxLength: 180, wide: true })}
    </section> : null}
    {showGroup("social") ? <section className="admin-edit-group">
      {title("social")}
      {input("facebookUrl", { placeholder: "https://facebook.com/…", hint: "Để trống thì dùng của website chính." })}
      {input("zaloUrl", { placeholder: "https://zalo.me/…", hint: "Để trống thì dùng của website chính." })}
      {input("youtubeUrl", { placeholder: "https://youtube.com/…", hint: "Để trống thì dùng của website chính." })}
      <AdminSwitch checked={form.showFloatingActions} description="Cụm nút Zalo, Facebook, Email, Gọi ở góc màn hình website nhánh." id="branch-floating-actions" label="Nút liên hệ nổi" onChange={(value) => update("showFloatingActions", value)} />
    </section> : null}
  </fieldset>;
}
