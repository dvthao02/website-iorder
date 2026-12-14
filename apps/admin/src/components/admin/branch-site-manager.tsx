"use client";

import { ExternalLink, FileText, House, Plus, SearchCheck } from "lucide-react";
import Link from "next/link";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { z } from "zod";

import { requestAdminJson } from "@/lib/admin-api";
import { branchNewPageHref, branchPagesListHref, branchSeoAdminHref, type BranchAdminTab } from "@/lib/branch-admin";
import { withEditorFrom } from "@/lib/editor-context";
import type { AdminPageListItem } from "@iorder/shared/server/pages/pages.contract";
import { branchSiteFrameSchema, type BranchSiteFrame } from "@iorder/shared/server/settings/branch-site-frame.contract";
import { pagePublicPath } from "@iorder/shared/server/shared/content-paths";
import { expectedVersionSchema } from "@iorder/shared/server/shared/content-version";
import { branchSiteConfig, type BranchSiteId } from "@iorder/shared/server/shared/branch-site-paths";
import { MediaPicker } from "./media-picker";
import { SettingsDetailPage } from "./settings-detail-page";
import { SiteHubList, type SiteHubRow } from "./site-hub";
import { AdminButton } from "./ui/admin-button";
import { AdminEditPanel, AdminSettingsSheet, useAdminEditPanel, type AdminSettingsGroup } from "./ui/admin-edit-panel";
import { AdminNotice, useAdminToast } from "./ui/admin-feedback";
import { AdminFormField } from "./ui/admin-form-field";
import { AdminInput } from "./ui/admin-input";
import { AdminMediaSummary } from "./ui/admin-media-summary";
import { useAdminPermissions } from "./ui/admin-permissions";
import { useAdminFormValidation } from "./ui/use-admin-form-validation";
import { useNavigationGuard } from "./ui/use-navigation-guard";
import { useUnsavedChanges } from "./ui/use-unsaved-changes";
import { useWebsiteUrl } from "./website-origin-context";

const saveResponseSchema = z.object({ frame: branchSiteFrameSchema, version: expectedVersionSchema });
const fields = {
  brandName: { label: "Tên thương hiệu", message: "Nhập tên từ 1 đến 80 ký tự." },
  logoMediaId: { label: "Logo", message: "Chọn logo hợp lệ từ thư viện." },
  description: { label: "Mô tả ngắn", message: "Mô tả không vượt quá 500 ký tự." },
  hotline: { label: "Hotline", message: "Hotline không vượt quá 60 ký tự." },
  email: { label: "Email", message: "Nhập email hợp lệ hoặc để trống." },
  ctaLabel: { label: "Chữ trên nút", message: "Chữ trên nút không vượt quá 40 ký tự." },
  ctaUrl: { label: "Liên kết của nút", message: "Nhập đường dẫn nội bộ (vd. /ev/lien-he) hoặc URL đầy đủ." },
  backLabel: { label: "Chữ liên kết về iOrder", message: "Nhập từ 1 đến 60 ký tự." },
  backUrl: { label: "Liên kết về iOrder", message: "Nhập đường dẫn nội bộ (/) hoặc URL đầy đủ." },
  copyrightName: { label: "Tên chủ sở hữu bản quyền", message: "Nhập tên từ 1 đến 180 ký tự." },
} as const;
type FieldKey = keyof typeof fields;

export type BranchSiteTab = BranchAdminTab;

/**
 * CMS › Website nhánh › <nhánh>: màn chính của một website nhánh (vd. iOrder EV ở /ev). Mỗi phần là một mục thanh bên (?tab=): Trang website
 * (trang CMS có slug bằng mã nhánh hoặc mang tiền tố nhánh, mỗi dòng mở màn sửa riêng với ?from=<mã>) | Giao diện & điều hướng (thương hiệu,
 * header, chân trang, hai menu riêng) | Cài đặt website (SEO trang chủ nhánh). Sản phẩm của nhánh là màn thiết bị lọc theo nhánh (?site=<mã>).
 */

export function BranchSiteManager({ disabled = false, menuEditor, initial, initialVersion, pages, menuCounts, siteId, tab }: { disabled?: boolean; menuEditor?: ReactNode; siteId: BranchSiteId; tab: BranchSiteTab; initial: BranchSiteFrame; initialVersion: number; pages: AdminPageListItem[]; menuCounts: { header: number; footer: number } }) {
  const site = branchSiteConfig(siteId);
  const version = useRef(initialVersion);
  const saving = useRef(false);
  const { can } = useAdminPermissions();
  const canUpdate = can("settings.update");
  const canCreatePage = can("pages.create");
  const websiteUrl = useWebsiteUrl();
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const { isDirty, markSaved, getSavedValue } = useUnsavedChanges(form);
  const { show } = useAdminToast();
  const validation = useAdminFormValidation<FieldKey>(`branch-site-${siteId}`, fields);
  useNavigationGuard(isDirty || busy, () => show(busy ? `Đang lưu cài đặt website ${site.name}. Vui lòng chờ trước khi rời trang.` : `Bạn có thay đổi chưa lưu ở Website ${site.name}.`, "warning"));

  const update = <Key extends keyof BranchSiteFrame>(key: Key, value: BranchSiteFrame[Key]) => setForm((current) => ({ ...current, [key]: value }));
  const locked = busy || !canUpdate;
  const panel = useAdminEditPanel({ busy, dirty: isDirty, discard: () => { setForm(getSavedValue()); validation.reset(); } });

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current || locked || uploading || !isDirty) return;
    const text = (value: string | null) => value?.trim() || null;
    const prepared = { ...form, brandName: form.brandName.trim(), description: text(form.description), hotline: text(form.hotline), email: text(form.email), ctaLabel: text(form.ctaLabel), ctaUrl: text(form.ctaUrl), backLabel: form.backLabel.trim(), backUrl: form.backUrl.trim(), copyrightName: form.copyrightName.trim() };
    const parsed = branchSiteFrameSchema.safeParse(prepared);
    if (!parsed.success) { validation.report(parsed.error.issues); return; }
    validation.reset(); saving.current = true; setBusy(true);
    try {
      const body = await requestAdminJson(`/api/v1/admin/branch-sites/${siteId}/frame`, "PUT", { values: parsed.data, expectedVersion: version.current }, `Không thể lưu cài đặt website ${site.name}.`);
      const saved = saveResponseSchema.safeParse(body);
      if (!saved.success) throw new Error("Phản hồi lưu không hợp lệ. Hãy tải lại trang trước khi lưu tiếp.");
      version.current = saved.data.version; setForm(saved.data.frame); markSaved(saved.data.frame);
      show(`Đã cập nhật website ${site.name}.`, "success");
      panel.finish();
    } catch (error) {
      show(error instanceof Error ? error.message : "Không kết nối được máy chủ.", "error");
    } finally { saving.current = false; setBusy(false); }
  }

  const saved = getSavedValue();
  const menuAnchor = `#branch-${siteId}-menu`;
  const linkValue = (label: string | null, url: string | null) => label && url ? <span>{label} <span className="admin-text-muted">→ {url}</span></span> : null;
  const groups: AdminSettingsGroup[] = [
    {
      title: "Thương hiệu",
      description: `Logo và tên ở đầu, cuối mọi trang của website ${site.shortName}. Chưa có logo riêng thì website hiện tên thương hiệu.`,
      rows: [
        { label: fields.brandName.label, field: validation.props("brandName").id, value: saved.brandName },
        { label: fields.logoMediaId.label, field: validation.props("logoMediaId").id, value: saved.logoMediaId ? <AdminMediaSummary label="Đã chọn logo" mediaId={saved.logoMediaId} /> : null, empty: "Chưa chọn, website hiện tên thương hiệu" },
        { label: fields.description.label, field: validation.props("description").id, value: saved.description, empty: "Chưa nhập, chân trang không có mô tả" },
      ],
    },
    {
      title: "Đầu trang",
      description: <>Menu sửa ở <a className="admin-link" href={menuAnchor}>Menu đầu trang {site.shortName}</a> bên dưới ({menuCounts.header} mục).</>,
      rows: [
        { label: "Nút nổi bật", field: validation.props("ctaLabel").id, value: linkValue(saved.ctaLabel, saved.ctaUrl), empty: "Chưa nhập, header không có nút" },
        { label: "Liên kết về iOrder", field: validation.props("backLabel").id, value: linkValue(saved.backLabel, saved.backUrl) },
      ],
    },
    {
      title: "Chân trang",
      description: <>Cột menu sửa ở <a className="admin-link" href={menuAnchor}>Menu chân trang {site.shortName}</a> bên dưới ({menuCounts.footer} mục). Địa chỉ, mạng xã hội lấy từ Thông tin doanh nghiệp.</>,
      rows: [
        { label: fields.hotline.label, field: validation.props("hotline").id, value: saved.hotline, empty: "Dùng hotline ở Thông tin doanh nghiệp" },
        { label: fields.email.label, field: validation.props("email").id, value: saved.email, empty: "Dùng email ở Thông tin doanh nghiệp" },
        { label: "Dòng bản quyền", field: validation.props("copyrightName").id, value: `© ${new Date().getFullYear()} ${saved.copyrightName}` },
      ],
    },
  ];

  const input = (key: Exclude<FieldKey, "logoMediaId" | "description">, options: { placeholder?: string; type?: string; maxLength?: number; hint?: string; wide?: boolean } = {}) => <AdminFormField error={validation.message(key)} hint={options.hint} id={validation.props(key).id} label={fields[key].label} wide={options.wide}>
    <AdminInput {...validation.props(key)} maxLength={options.maxLength} onChange={(event) => update(key, event.target.value)} placeholder={options.placeholder} type={options.type ?? "text"} value={form[key] ?? ""} />
  </AdminFormField>;

  const homePage = pages.find((page) => page.slug === site.homeSlug);
  const orderedPages = homePage ? [homePage, ...pages.filter((page) => page !== homePage)] : pages;
  const pageRows = orderedPages.map((page): SiteHubRow => ({ key: page.id, label: page.title, href: withEditorFrom(`/admin/pages/${page.id}`, siteId), path: pagePublicPath(page.slug), status: page.status, icon: page === homePage ? House : FileText, badge: page === homePage ? "Trang chủ" : undefined }));
  const openSite = homePage?.status === "published" ? <AdminButton href={websiteUrl(site.path)} leadingIcon={<ExternalLink aria-hidden="true" size={16} />} size="sm" target="_blank" variant="secondary">Mở website {site.shortName}</AdminButton> : null;
  return <SettingsDetailPage bare className="admin-footer-settings" description={`Website nhánh ${site.name} tại ${site.path}: trang${site.hasProducts ? ", sản phẩm" : ""}, header, chân trang và menu riêng, không dùng của website chính. Mỗi trang${site.hasProducts ? " và sản phẩm" : ""} có màn sửa, đường dẫn và trạng thái xuất bản riêng.`} title={`Website ${site.name}`}>
    <div className="admin-footer-settings__layout">
      {disabled ? <AdminNotice tone="warning">Website nhánh này đang tắt: khách mở {site.path} được đưa về trang chủ iOrder.vn và trang{site.hasProducts ? ", sản phẩm" : ""} của nhánh không có trong sitemap. Bạn vẫn sửa và xem trước được; bật lại ở <Link href="/admin/branch-sites">Website nhánh</Link>.</AdminNotice> : null}
      {tab === "pages" ? <>
        <SiteHubList actions={<>
          {openSite}
          <AdminButton href={branchPagesListHref(site)} size="sm" variant="secondary">Xem dạng bảng</AdminButton>
          {/* Nhánh mới chưa có trang chủ: tạo sẵn trang đường dẫn bằng mã nhánh (mở ở /<mã> khi xuất bản). */}
          {canCreatePage && !homePage ? <AdminButton href={branchNewPageHref(site, true)} leadingIcon={<House aria-hidden="true" size={16} />} size="sm">Tạo trang chủ {site.shortName}</AdminButton> : null}
          {canCreatePage ? <AdminButton href={branchNewPageHref(site)} leadingIcon={<Plus aria-hidden="true" size={16} />} size="sm" variant={homePage ? "primary" : "secondary"}>Tạo trang {site.shortName}</AdminButton> : null}
        </>} empty={`Chưa có trang ${site.shortName}. Bấm “Tạo trang chủ ${site.shortName}” (đường dẫn ${site.homeSlug}) rồi xuất bản để mở ${site.path}.`} hint={`Trang có đường dẫn ${site.homeSlug} là trang chủ ${site.path}; đường dẫn bắt đầu bằng ${site.slugPrefix} nằm dưới ${site.path} (${site.slugPrefix}gioi-thieu → ${site.path}/gioi-thieu). Trang chỉ hiện khi đã xuất bản.`} rows={pageRows} title={`Trang của website ${site.shortName}`} />
      </> : null}
      {tab === "appearance" ? <>
        <AdminSettingsSheet canEdit={canUpdate} groups={groups} id={`branch-site-${siteId}`} onEdit={panel.open} />
        {menuEditor ? <section className="scroll-mt-4" id={menuAnchor.slice(1)}>{menuEditor}</section> : null}
      </> : null}
      {tab === "settings" ? <SiteHubList hint={`Tiêu đề, mô tả và ảnh chia sẻ khi gửi liên kết ${site.path} lấy từ trang chủ ${site.shortName}. Trang con có SEO riêng ở màn sửa của từng trang.`} rows={[
        homePage
          ? { key: "seo", icon: SearchCheck, label: `SEO & xuất bản trang chủ ${site.shortName}`, href: branchSeoAdminHref(site), path: site.path, status: homePage.status }
          : { key: "seo", icon: SearchCheck, label: `SEO & xuất bản trang chủ ${site.shortName}`, path: site.path, meta: `Chưa có trang chủ ${site.shortName} (đường dẫn ${site.homeSlug})` },
      ]} title="Cài đặt website" /> : null}
      <AdminEditPanel busy={busy} canUpdate={canUpdate} dirty={isDirty} id={`branch-site-${siteId}-editor`} isOpen={panel.isOpen} note="Chưa đăng cho tới khi bấm “Lưu cài đặt”." onCancel={() => void panel.cancel()} onSubmit={save} pending={uploading} saveLabel="Lưu cài đặt" size="md" title={`Sửa website ${site.name}`}>
        {validation.summary}
        <fieldset className="grid gap-4" disabled={locked}>
          {input("brandName", { maxLength: 80, placeholder: site.name })}
          <div {...validation.props("logoMediaId")} tabIndex={-1}>
            <MediaPicker disabled={locked} hint={`Hiện ở đầu và cuối website ${site.shortName}. Nên dùng PNG hoặc WebP nền trong suốt.`} label={`Logo ${site.name}`} onChange={(logoMediaId) => update("logoMediaId", logoMediaId)} onUploadingChange={setUploading} value={form.logoMediaId} />
            {validation.message("logoMediaId")}
          </div>
          <AdminFormField error={validation.message("description")} hint="Một hai câu giới thiệu dưới logo ở chân trang." id={validation.props("description").id} label={fields.description.label} wide>
            <textarea {...validation.props("description")} className="block w-full" maxLength={500} onChange={(event) => update("description", event.target.value || null)} rows={3} value={form.description ?? ""} />
          </AdminFormField>
          <div className="admin-form-grid">
            {input("ctaLabel", { maxLength: 40, placeholder: "Nhận báo giá", hint: "Để trống thì header không có nút." })}
            {input("ctaUrl", { placeholder: `${site.path}/lien-he` })}
            {input("backLabel", { maxLength: 60, placeholder: "Về iOrder" })}
            {input("backUrl", { placeholder: "/", hint: "/ là trang chủ iOrder." })}
            {input("hotline", { maxLength: 60, hint: "Để trống thì dùng hotline của doanh nghiệp." })}
            {input("email", { type: "email", hint: "Để trống thì dùng email của doanh nghiệp." })}
            {input("copyrightName", { maxLength: 180, wide: true })}
          </div>
        </fieldset>
      </AdminEditPanel>
    </div>
  </SettingsDetailPage>;
}
