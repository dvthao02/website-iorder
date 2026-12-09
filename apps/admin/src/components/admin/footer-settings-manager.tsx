"use client";

import { Building2, Eye, Landmark, Link2, MapPin, Menu, Phone, Share2, Smartphone, X } from "lucide-react";
import { useRef, useState, type FormEvent } from "react";
import { z } from "zod";

import { requestAdminJson } from "@/lib/admin-api";
import type { NavigationItems } from "@iorder/shared/server/navigation/navigation.contract";
import type { ExternalLinks } from "@iorder/shared/server/settings/external-links.contract";
import { footerConfigSchema, type FooterConfig } from "@iorder/shared/server/settings/footer-config.contract";
import type { ProfileInput } from "@iorder/shared/server/settings/profile.contract";
import { expectedVersionSchema } from "@iorder/shared/server/shared/content-version";
import { SettingsDetailPage } from "./settings-detail-page";
import { AdminButton } from "./ui/admin-button";
import { AdminEditPanel, AdminSummaryCard, useAdminEditPanel } from "./ui/admin-edit-panel";
import { useAdminToast } from "./ui/admin-feedback";
import { AdminFormField } from "./ui/admin-form-field";
import { AdminInput } from "./ui/admin-input";
import { useAdminPermissions } from "./ui/admin-permissions";
import { AdminSwitch } from "./ui/admin-switch";
import { useAdminFormValidation } from "./ui/use-admin-form-validation";
import { useNavigationGuard } from "./ui/use-navigation-guard";
import { useUnsavedChanges } from "./ui/use-unsaved-changes";

const saveResponseSchema = z.object({ config: footerConfigSchema, version: expectedVersionSchema });
const fields = {
  description: { label: "Mô tả ngắn", message: "Mô tả không vượt quá 500 ký tự." },
  copyrightName: { label: "Tên chủ sở hữu bản quyền", message: "Nhập tên từ 1 đến 180 ký tự." },
  developerName: { label: "Đơn vị phát triển", message: "Tên đơn vị phát triển không vượt quá 180 ký tự." },
  developerUrl: { label: "Liên kết đơn vị phát triển", message: "Nhập URL đầy đủ hợp lệ hoặc để trống." },
  dmcaLabel: { label: "Tên chứng nhận bảo vệ", message: "Nhập tên từ 1 đến 80 ký tự." },
  dmcaUrl: { label: "Liên kết chứng nhận bảo vệ", message: "Nhập URL đầy đủ hợp lệ hoặc để trống." },
} as const;

const areaLabels: Array<[keyof FooterConfig, string]> = [["showCompanyInfo", "Thông tin doanh nghiệp"], ["showDescription", "Mô tả ngắn"], ["showContact", "Thông tin liên hệ"], ["showSocials", "Mạng xã hội"], ["showNavigation", "Menu chân trang"], ["showAddresses", "Địa chỉ văn phòng"], ["showAppDownloads", "Nút tải ứng dụng"], ["showBankAccounts", "Tài khoản ngân hàng"], ["showCopyright", "Dòng bản quyền"], ["showDmca", "Chứng nhận bảo vệ bản quyền"]];

function descendants(items: NavigationItems, key: string) {
  const result: NavigationItems = [];
  const visit = (parentKey: string) => {
    for (const item of items) if (item.parentKey === parentKey && item.isEnabled) { result.push(item); visit(item.key); }
  };
  visit(key);
  return result;
}

type DeclaredCounts = { contacts: number; socials: number; menuGroups: number; offices: number; apps: number; banks: number };

/** Số mục đã khai báo ở các màn nguồn (Thông tin doanh nghiệp, Menu, Liên kết), tính cùng cách với website. */
function declaredCounts(profile: ProfileInput | null, links: ExternalLinks | null, navigation: NavigationItems): DeclaredCounts {
  const emails = [profile?.salesEmail, profile?.supportEmail].filter((email, index, list) => Boolean(email) && list.indexOf(email) === index);
  return {
    contacts: [profile?.hotline, profile?.workingHours].filter(Boolean).length + emails.length,
    socials: [links?.facebook, links?.zalo, links?.youtube].filter(Boolean).length + (links?.others?.length ?? 0),
    menuGroups: navigation.filter((item) => item.isEnabled && item.parentKey === null).length,
    offices: (profile?.address ?? "").split(/\r?\n/).filter((line) => line.trim()).length,
    apps: [links?.appStore, links?.googlePlay].filter(Boolean).length,
    banks: (profile?.bankAccounts ?? []).filter((account) => account.bankName.trim() && account.accountNumber.trim()).length,
  };
}
const areaCounts: Partial<Record<keyof FooterConfig, [keyof DeclaredCounts, string]>> = { showContact: ["contacts", "thông tin"], showSocials: ["socials", "liên kết"], showNavigation: ["menuGroups", "cột menu"], showAddresses: ["offices", "văn phòng"], showAppDownloads: ["apps", "ứng dụng"], showBankAccounts: ["banks", "tài khoản"] };
const declared = (count: number, unit: string) => count > 0 ? `Đã khai báo ${count} ${unit}.` : "Chưa khai báo: nhóm này sẽ không hiện trên website.";

function FooterPreview({ config, profile, links, navigation, seoDescription }: { config: FooterConfig; profile: ProfileInput | null; links: ExternalLinks | null; navigation: NavigationItems; seoDescription: string | null }) {
  const items = config.showNavigation ? navigation.filter((item) => item.isEnabled) : [];
  const groups = items.filter((item) => item.parentKey === null);
  const description = config.showDescription ? config.description || seoDescription : null;
  const contacts = config.showContact ? [profile?.hotline, profile?.salesEmail, profile?.supportEmail, profile?.workingHours].filter(Boolean) : [];
  const socials = config.showSocials ? [["Facebook", links?.facebook], ["Zalo", links?.zalo], ["YouTube", links?.youtube], ...(links?.others ?? []).map((link) => [link.label, link.url])].filter(([, url]) => Boolean(url)) : [];
  const banks = config.showBankAccounts ? profile?.bankAccounts ?? [] : [];
  const stores = config.showAppDownloads ? [["App Store", links?.appStore], ["Google Play", links?.googlePlay]].filter(([, url]) => Boolean(url)) : [];
  const addresses = config.showAddresses ? (profile?.address ?? "").split(/\r?\n/).map((line) => line.trim()).filter(Boolean) : [];
  const showProfile = config.showCompanyInfo || Boolean(description) || contacts.length > 0 || socials.length > 0;

  return <figure className="admin-footer-preview" data-testid="footer-preview">
    <div className="admin-footer-preview__canvas">
      {showProfile || groups.length ? <div className="admin-footer-preview__main">
        {showProfile ? <section className="admin-footer-preview__brand">
          {config.showCompanyInfo ? <><strong>{profile?.companyName || "iOrder"}</strong>{profile?.legalName ? <span>{profile.legalName}</span> : null}</> : null}
          {description ? <p>{description}</p> : null}
          {contacts.length ? <ul>{profile?.hotline ? <li><Phone aria-hidden="true" size={13} />{profile.hotline}</li> : null}{profile?.salesEmail ? <li>{profile.salesEmail}</li> : null}{profile?.supportEmail && profile.supportEmail !== profile.salesEmail ? <li>{profile.supportEmail}</li> : null}{profile?.workingHours ? <li>{profile.workingHours}</li> : null}</ul> : null}
          {socials.length ? <div className="admin-footer-preview__chips">{socials.map(([label]) => <span key={label}>{label}</span>)}</div> : null}
        </section> : null}
        {groups.map((group) => <section className="admin-footer-preview__menu" key={group.key}><strong>{group.label}</strong><ul>{descendants(items, group.key).map((item) => <li key={item.key}>{item.label}</li>)}</ul></section>)}
      </div> : null}
      {addresses.length || banks.length || stores.length ? <div className="admin-footer-preview__sub" data-testid="footer-preview-sub">
        {addresses.length ? <section data-group="offices"><strong>Hệ thống văn phòng ({addresses.length})</strong><ul>{addresses.map((address) => <li key={address}><MapPin aria-hidden="true" size={13} />{address}</li>)}</ul></section> : null}
        {banks.length ? <section data-group="payment"><strong>Thông tin thanh toán ({banks.length})</strong><ul>{banks.map((bank) => <li key={`${bank.bankName}${bank.accountNumber}`}><Landmark aria-hidden="true" size={13} /><span><b>{bank.bankName}</b> · {bank.accountNumber}<br />{bank.accountName}{bank.branch ? ` · ${bank.branch}` : ""}</span></li>)}</ul></section> : null}
        {stores.length ? <section data-group="apps"><strong>Tải ứng dụng ({stores.length})</strong><ul><li><Smartphone aria-hidden="true" size={13} />{stores.map(([label]) => label).join(" · ")}</li></ul></section> : null}
      </div> : null}
      {config.showCopyright || config.showDmca ? <div className="admin-footer-preview__bottom">
        {config.showCopyright ? <span>© {new Date().getFullYear()} {config.copyrightName}{config.developerName ? ` · Phát triển bởi ${config.developerName}` : ""}</span> : null}
        {config.showDmca ? <span>Bản quyền được bảo vệ bởi {config.dmcaLabel}</span> : null}
      </div> : null}
    </div>
    <figcaption>Xem trước cập nhật ngay theo nội dung đang nhập. Màu sắc và khoảng cách trên website vẫn theo giao diện chung.</figcaption>
  </figure>;
}

export function FooterSettingsManager({ initial, initialVersion, profile, links, navigation, seoDescription }: { initial: FooterConfig; initialVersion: number; profile: ProfileInput | null; links: ExternalLinks | null; navigation: NavigationItems; seoDescription: string | null }) {
  const version = useRef(initialVersion);
  const saving = useRef(false);
  const previewDialog = useRef<HTMLDialogElement>(null);
  const { can } = useAdminPermissions();
  const canUpdate = can("settings.update");
  const [config, setConfig] = useState(initial);
  const [busy, setBusy] = useState(false);
  const { isDirty, markSaved, getSavedValue } = useUnsavedChanges(config);
  const { show } = useAdminToast();
  const validation = useAdminFormValidation<keyof typeof fields>("footer-settings", fields);
  useNavigationGuard(isDirty || busy, () => show(busy ? "Đang lưu chân trang. Vui lòng chờ trước khi rời trang." : "Bạn có thay đổi chân trang chưa lưu.", "warning"));

  const update = <Key extends keyof FooterConfig>(key: Key, value: FooterConfig[Key]) => setConfig((current) => ({ ...current, [key]: value }));
  const locked = busy || !canUpdate;
  const discard = () => { setConfig(getSavedValue()); validation.reset(); };
  const panel = useAdminEditPanel({ busy, dirty: isDirty, discard });

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving.current || locked || !isDirty) return;
    const prepared = {
      ...config,
      description: config.description?.trim() || null,
      copyrightName: config.copyrightName.trim(),
      developerName: config.developerName?.trim() || null,
      developerUrl: config.developerUrl?.trim() || null,
      dmcaLabel: config.dmcaLabel.trim(),
      dmcaUrl: config.dmcaUrl?.trim() || null,
    };
    const parsed = footerConfigSchema.safeParse(prepared);
    if (!parsed.success) { validation.report(parsed.error.issues); return; }
    validation.reset(); saving.current = true; setBusy(true);
    try {
      const body = await requestAdminJson("/api/v1/admin/footer-config", "PUT", { values: parsed.data, expectedVersion: version.current }, "Không thể lưu cấu hình chân trang.");
      const saved = saveResponseSchema.safeParse(body);
      if (!saved.success) throw new Error("Phản hồi lưu chân trang không hợp lệ. Hãy tải lại trước khi lưu tiếp.");
      version.current = saved.data.version; setConfig(saved.data.config); markSaved(saved.data.config);
      show("Đã cập nhật chân trang website.", "success");
      panel.finish();
    } catch (error) {
      show(error instanceof Error ? error.message : "Không kết nối được máy chủ.", "error");
    } finally { saving.current = false; setBusy(false); }
  }

  const saved = getSavedValue();
  const counts = declaredCounts(profile, links, navigation);
  return <SettingsDetailPage bare className="admin-footer-settings" description="Quản lý tập trung nội dung và các vùng hiển thị ở cuối website. Thay đổi chỉ áp dụng sau khi bấm Lưu." title="Chân trang website">
    <div className="admin-footer-settings__layout">
      <AdminSummaryCard canEdit={canUpdate} description="Quản lý tập trung nội dung và các vùng hiển thị ở cuối website. Bấm “Chỉnh sửa” để đổi; thay đổi chỉ áp dụng sau khi bấm Lưu." id="footer" items={[
        ...areaLabels.map(([key, label]) => {
          const area = areaCounts[key];
          const count = area ? counts[area[0]] : null;
          return { label, value: <span className={saved[key] ? "" : "admin-text-muted"}>{saved[key] ? "Hiện" : "Ẩn"}{area && count !== null ? <span className="admin-text-muted"> · {count > 0 ? `${count} ${area[1]}` : "chưa khai báo"}</span> : null}</span> };
        }),
        { label: "Nội dung mô tả riêng", value: saved.description, wide: true },
        { label: "Chủ sở hữu bản quyền", value: saved.copyrightName }, { label: "Đơn vị phát triển", value: saved.developerName },
        { label: "Tên chứng nhận bảo vệ", value: saved.dmcaLabel },
      ]} onEdit={panel.open} status={<AdminButton data-testid="open-footer-preview" leadingIcon={<Eye aria-hidden="true" size={16} />} onClick={() => previewDialog.current?.showModal()} variant="secondary">Xem trước chân trang</AdminButton>} title="Nội dung và cách hiển thị">
        <ul className="admin-footer-settings__sources" aria-label="Dữ liệu dùng trong chân trang">
          <li><AdminButton href="/admin/company-profile" leadingIcon={<Building2 aria-hidden="true" size={15} />} size="sm" variant="secondary">Thông tin doanh nghiệp</AdminButton><span>{counts.offices} văn phòng · {counts.banks} tài khoản ngân hàng · {counts.contacts} thông tin liên hệ</span></li>
          <li><AdminButton href="/admin/menu?location=footer" leadingIcon={<Menu aria-hidden="true" size={15} />} size="sm" variant="secondary">Menu chân trang</AdminButton><span>{counts.menuGroups} cột menu</span></li>
          <li><AdminButton href="/admin/external-links" leadingIcon={<Link2 aria-hidden="true" size={15} />} size="sm" variant="secondary">Liên kết & Mạng xã hội</AdminButton><span>{counts.socials} mạng xã hội · {counts.apps} ứng dụng</span></li>
        </ul>
      </AdminSummaryCard>
      <AdminEditPanel busy={busy} canUpdate={canUpdate} dirty={isDirty} id="footer-editor" isOpen={panel.isOpen} note="Giữ bố cục, màu và kiểu chữ theo giao diện website. Chưa đăng cho tới khi bấm “Lưu chân trang”." onCancel={() => void panel.cancel()} onSubmit={save} saveLabel="Lưu chân trang" size="md" title="Chân trang website">
        {validation.summary}
        <fieldset className="grid gap-4" disabled={locked}>
          <AdminFormField error={validation.message("description")} hint="Để trống thì dùng Mô tả mặc định trong mục Tên miền & SEO. Tắt vùng mô tả nếu không muốn hiện dòng này." id={validation.props("description").id} label="Mô tả ngắn dưới tên doanh nghiệp" wide>
            <textarea {...validation.props("description")} className="block w-full" maxLength={500} onChange={(event) => update("description", event.target.value || null)} rows={3} value={config.description ?? ""} />
          </AdminFormField>
          <div className="admin-footer-settings__switches">
            <AdminSwitch checked={config.showCompanyInfo} description="Logo, tên doanh nghiệp và tên pháp lý." disabled={locked} label="Thông tin doanh nghiệp" onChange={(value) => update("showCompanyInfo", value)} />
            <AdminSwitch checked={config.showDescription} description="Mô tả riêng phía trên hoặc mô tả SEO mặc định." disabled={locked} label="Mô tả ngắn" onChange={(value) => update("showDescription", value)} />
            <AdminSwitch checked={config.showContact} description={`Hotline, email kinh doanh, email hỗ trợ và giờ làm việc. ${declared(counts.contacts, "thông tin")}`} disabled={locked} label="Thông tin liên hệ" onChange={(value) => update("showContact", value)} />
            <AdminSwitch checked={config.showSocials} description={`Facebook, Zalo, YouTube và liên kết khác. ${declared(counts.socials, "liên kết")}`} disabled={locked} label="Mạng xã hội" onChange={(value) => update("showSocials", value)} />
            <AdminSwitch checked={config.showNavigation} description={`Các cột trong Menu chân trang. ${declared(counts.menuGroups, "cột")}`} disabled={locked} label="Menu chân trang" onChange={(value) => update("showNavigation", value)} />
            <AdminSwitch checked={config.showAddresses} description={`Nhóm “Hệ thống văn phòng”: mỗi dòng địa chỉ là một văn phòng. ${declared(counts.offices, "văn phòng")}`} disabled={locked} label="Địa chỉ văn phòng" onChange={(value) => update("showAddresses", value)} />
            <AdminSwitch checked={config.showBankAccounts} description={`Nhóm “Thông tin thanh toán”: nhập ở Thông tin doanh nghiệp, có nút sao chép. ${declared(counts.banks, "tài khoản")}`} disabled={locked} label="Tài khoản ngân hàng" onChange={(value) => update("showBankAccounts", value)} />
            <AdminSwitch checked={config.showAppDownloads} description={`Nhóm “Tải ứng dụng”: App Store và Google Play. ${declared(counts.apps, "ứng dụng")}`} disabled={locked} label="Nút tải ứng dụng" onChange={(value) => update("showAppDownloads", value)} />
          </div>
        </fieldset>

        <section className="admin-footer-settings__group" aria-labelledby="footer-copyright-title">
          <header><Share2 aria-hidden="true" size={17} /><div><h3 id="footer-copyright-title">Bản quyền và đơn vị phát triển</h3><p>Năm bản quyền tự cập nhật theo năm hiện tại.</p></div></header>
          <fieldset className="grid gap-4" disabled={locked}>
            <AdminSwitch checked={config.showCopyright} disabled={locked} label="Hiện dòng bản quyền" onChange={(value) => update("showCopyright", value)} />
            <div className="admin-form-grid">
              <AdminFormField error={validation.message("copyrightName")} id={validation.props("copyrightName").id} label="Tên chủ sở hữu bản quyền"><AdminInput {...validation.props("copyrightName")} maxLength={180} onChange={(event) => update("copyrightName", event.target.value)} value={config.copyrightName} /></AdminFormField>
              <AdminFormField error={validation.message("developerName")} id={validation.props("developerName").id} label="Đơn vị phát triển"><AdminInput {...validation.props("developerName")} maxLength={180} onChange={(event) => update("developerName", event.target.value || null)} value={config.developerName ?? ""} /></AdminFormField>
              <AdminFormField error={validation.message("developerUrl")} id={validation.props("developerUrl").id} label="Liên kết đơn vị phát triển" wide><AdminInput {...validation.props("developerUrl")} onChange={(event) => update("developerUrl", event.target.value || null)} placeholder="https://…" type="url" value={config.developerUrl ?? ""} /></AdminFormField>
            </div>
            <AdminSwitch checked={config.showDmca} disabled={locked} label="Hiện chứng nhận bảo vệ bản quyền" onChange={(value) => update("showDmca", value)} />
            <div className="admin-form-grid">
              <AdminFormField error={validation.message("dmcaLabel")} id={validation.props("dmcaLabel").id} label="Tên chứng nhận bảo vệ"><AdminInput {...validation.props("dmcaLabel")} maxLength={80} onChange={(event) => update("dmcaLabel", event.target.value)} value={config.dmcaLabel} /></AdminFormField>
              <AdminFormField error={validation.message("dmcaUrl")} id={validation.props("dmcaUrl").id} label="Liên kết chứng nhận bảo vệ"><AdminInput {...validation.props("dmcaUrl")} onChange={(event) => update("dmcaUrl", event.target.value || null)} placeholder="https://…" type="url" value={config.dmcaUrl ?? ""} /></AdminFormField>
            </div>
          </fieldset>
        </section>
      </AdminEditPanel>

      <dialog aria-labelledby="footer-preview-title" className="admin-footer-preview-dialog" data-testid="footer-preview-dialog" onMouseDown={(event) => { if (event.target === event.currentTarget) previewDialog.current?.close(); }} ref={previewDialog}>
        <header><div><h2 id="footer-preview-title">Xem trước chân trang</h2><p>Dữ liệu doanh nghiệp, menu và mạng xã hội được lấy từ các màn quản lý hiện có.</p></div><AdminButton leadingIcon={<X aria-hidden="true" size={16} />} onClick={() => previewDialog.current?.close()} variant="secondary">Đóng xem trước</AdminButton></header>
        <div className="admin-footer-preview-dialog__body">
          <FooterPreview config={config} links={links} navigation={navigation} profile={profile} seoDescription={seoDescription} />
        </div>
      </dialog>
    </div>
  </SettingsDetailPage>;
}
