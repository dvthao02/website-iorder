"use client";

import { AlignLeft, Building2, ChevronDown, ChevronUp, Eye, GripVertical, Landmark, Link2, MapPin, Menu, Phone, Share2, Smartphone, X, type LucideIcon } from "lucide-react";
import Link from "next/link";
import { Fragment, useRef, useState, type FormEvent, type ReactNode } from "react";
import { z } from "zod";

import { requestAdminJson } from "@/lib/admin-api";
import type { NavigationItems } from "@iorder/shared/server/navigation/navigation.contract";
import type { ExternalLinks } from "@iorder/shared/server/settings/external-links.contract";
import { footerConfigSchema, type FooterConfig, type FooterProfileBlock, type FooterSubGroup } from "@iorder/shared/server/settings/footer-config.contract";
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
import { reorder, useDragReorder } from "./ui/use-drag-reorder";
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

type BlockMeta = { label: string; icon: LucideIcon; show: "showCompanyInfo" | "showDescription" | "showContact" | "showSocials" | "showAddresses" | "showAppDownloads" | "showBankAccounts"; count?: keyof DeclaredCounts; unit?: string };

/** Các khối ở cột giới thiệu (bên trái hàng menu): tên, biểu tượng, công tắc bật/tắt và số mục đã khai báo ở màn nguồn. */
const profileMeta: Record<FooterProfileBlock, BlockMeta> = {
  company: { label: "Logo và tên doanh nghiệp", icon: Building2, show: "showCompanyInfo" },
  description: { label: "Mô tả ngắn", icon: AlignLeft, show: "showDescription" },
  contact: { label: "Thông tin liên hệ", icon: Phone, show: "showContact", count: "contacts", unit: "thông tin" },
  socials: { label: "Mạng xã hội", icon: Share2, show: "showSocials", count: "socials", unit: "liên kết" },
};
/** Ba nhóm ở dải thông tin dưới hàng menu. */
const subGroupMeta: Record<FooterSubGroup, BlockMeta> = {
  offices: { label: "Hệ thống văn phòng", icon: MapPin, show: "showAddresses", count: "offices", unit: "văn phòng" },
  payment: { label: "Thông tin thanh toán", icon: Landmark, show: "showBankAccounts", count: "banks", unit: "tài khoản" },
  apps: { label: "Tải ứng dụng", icon: Smartphone, show: "showAppDownloads", count: "apps", unit: "ứng dụng" },
};

/** Thứ tự các khối trong một cột chân trang: kéo ở tay nắm (máy tính) hoặc dùng nút mũi tên / Alt + phím lên xuống (bàn phím, cảm ứng); công tắc bật/tắt ngay trên từng hàng. Xem trước đổi ngay, chỉ áp dụng cho website sau khi Lưu; khối đang ẩn hoặc chưa có dữ liệu vẫn giữ chỗ trong thứ tự. */
function FooterBlockOrder<Key extends string>({ ariaLabel, order, meta, config, counts, disabled, onChange, onToggle }: { ariaLabel: string; order: Key[]; meta: Record<Key, BlockMeta>; config: FooterConfig; counts: DeclaredCounts; disabled: boolean; onChange: (next: Key[]) => void; onToggle: (show: BlockMeta["show"], value: boolean) => void }) {
  const list = useRef<HTMLOListElement>(null);
  const drag = useDragReorder({ touch: true, canDrag: () => !disabled, onDrop: (from, to, position) => onChange(reorder(order, from, to, position)) });
  function move(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (disabled || target < 0 || target >= order.length) return;
    const next = [...order]; [next[index], next[target]] = [next[target], next[index]]; onChange(next);
    requestAnimationFrame(() => list.current?.querySelectorAll<HTMLButtonElement>("[data-move=\"up\"],[data-move=\"down\"]")[target * 2 + (direction === -1 ? 0 : 1)]?.focus());
  }
  return <ol aria-label={ariaLabel} className="admin-footer-order" ref={list}>
    {order.map((key, index) => {
      const item = meta[key];
      const Icon = item.icon;
      const count = item.count ? counts[item.count] : null;
      const on = config[item.show];
      const status = !on ? "Đang ẩn" : count === null ? "Đang hiện" : count > 0 ? `Đang hiện · ${count} ${item.unit}` : "Chưa khai báo, chưa hiện";
      return <li className="admin-footer-order__item" key={key} {...drag.itemProps(index)}>
        <button aria-label={`Sắp xếp ${item.label}`} className="admin-drag-handle" disabled={disabled} {...drag.handleProps(index)} onKeyDown={(event) => { if (event.altKey && (event.key === "ArrowUp" || event.key === "ArrowDown")) { event.preventDefault(); move(index, event.key === "ArrowUp" ? -1 : 1); } }} title="Kéo để sắp xếp; bàn phím dùng Alt + phím lên/xuống" type="button"><GripVertical aria-hidden="true" size={14} /></button>
        <span className="admin-footer-order__position">{index + 1}</span>
        <Icon aria-hidden="true" className="admin-footer-order__icon" size={16} />
        <span className="admin-footer-order__label"><strong>{item.label}</strong><small className={on && (count === null || count > 0) ? "" : "admin-text-muted"}>{status}</small></span>
        <span className="admin-footer-order__moves">
          <button aria-label={`Đưa ${item.label} lên trước`} data-move="up" disabled={disabled || index === 0} onClick={() => move(index, -1)} title="Đưa lên trước" type="button"><ChevronUp aria-hidden="true" size={15} /></button>
          <button aria-label={`Đưa ${item.label} ra sau`} data-move="down" disabled={disabled || index === order.length - 1} onClick={() => move(index, 1)} title="Đưa ra sau" type="button"><ChevronDown aria-hidden="true" size={15} /></button>
        </span>
        <FooterBlockSwitch checked={on} disabled={disabled} label={item.label} onChange={(value) => onToggle(item.show, value)} />
      </li>;
    })}
  </ol>;
}

/** Công tắc gọn trên hàng sắp xếp (cùng kiểu AdminSwitch, không có tên và mô tả riêng vì hàng đã ghi). */
function FooterBlockSwitch({ checked, disabled, label, onChange }: { checked: boolean; disabled: boolean; label: string; onChange: (value: boolean) => void }) {
  return <label className="admin-switch">
    <input aria-label={`Hiện ${label}`} checked={checked} disabled={disabled} onChange={(event) => onChange(event.target.checked)} role="switch" type="checkbox" />
    <span aria-hidden="true" className="admin-switch__track"><span /></span>
    <span aria-hidden="true">{checked ? "Bật" : "Tắt"}</span>
  </label>;
}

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
  const previewSections: Record<FooterSubGroup, ReactNode> = {
    offices: addresses.length ? <section data-group="offices"><strong>Văn phòng ({addresses.length})</strong><ul>{addresses.map((address) => <li key={address}><MapPin aria-hidden="true" size={13} />{address}</li>)}</ul></section> : null,
    payment: banks.length ? <section data-group="payment"><strong>Thông tin thanh toán ({banks.length})</strong><ul>{banks.map((bank) => <li key={`${bank.bankName}${bank.accountNumber}`}><Landmark aria-hidden="true" size={13} /><span><b>{bank.bankName}</b> · {bank.accountNumber}<br />{bank.accountName}{bank.branch ? ` · ${bank.branch}` : ""}{bank.qrMediaId ? " · có mã QR" : ""}</span></li>)}</ul></section> : null,
    apps: stores.length ? <section data-group="apps"><strong>Tải ứng dụng ({stores.length})</strong><ul><li><Smartphone aria-hidden="true" size={13} />{stores.map(([label]) => label).join(" · ")}</li></ul></section> : null,
  };

  const previewProfile: Record<FooterProfileBlock, ReactNode> = {
    company: config.showCompanyInfo ? <><strong>{profile?.companyName || "iOrder"}</strong>{profile?.legalName ? <span>{profile.legalName}</span> : null}</> : null,
    description: description ? <p>{description}</p> : null,
    contact: contacts.length ? <ul>{profile?.hotline ? <li><Phone aria-hidden="true" size={13} />{profile.hotline}</li> : null}{profile?.salesEmail ? <li>{profile.salesEmail}</li> : null}{profile?.supportEmail && profile.supportEmail !== profile.salesEmail ? <li>{profile.supportEmail}</li> : null}{profile?.workingHours ? <li>{profile.workingHours}</li> : null}</ul> : null,
    socials: socials.length ? <div className="admin-footer-preview__chips">{socials.map(([label]) => <span key={label}>{label}</span>)}</div> : null,
  };

  return <figure className="admin-footer-preview" data-testid="footer-preview">
    <div className="admin-footer-preview__canvas">
      {showProfile || groups.length ? <div className="admin-footer-preview__main">
        {showProfile ? <section className="admin-footer-preview__brand">
          {config.profileOrder.map((key) => <Fragment key={key}>{previewProfile[key]}</Fragment>)}
        </section> : null}
        {groups.map((group) => <section className="admin-footer-preview__menu" key={group.key}><strong>{group.label}</strong><ul>{descendants(items, group.key).map((item) => <li key={item.key}>{item.label}</li>)}</ul></section>)}
      </div> : null}
      {banks.length || stores.length || addresses.length ? <div className="admin-footer-preview__sub" data-testid="footer-preview-sub">
        {config.subOrder.map((key) => <Fragment key={key}>{previewSections[key]}</Fragment>)}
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
        { label: "Thứ tự cột giới thiệu (trên xuống)", value: saved.profileOrder.map((key) => profileMeta[key].label).join(" → "), wide: true },
        { label: "Thứ tự dải thông tin (trái sang phải)", value: saved.subOrder.map((key) => subGroupMeta[key].label).join(" → "), wide: true },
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
        </fieldset>

        <section className="admin-footer-settings__group" aria-labelledby="footer-left-title">
          <header><GripVertical aria-hidden="true" size={17} /><div><h3 id="footer-left-title">Cột giới thiệu (bên trái menu)</h3><p>Kéo thả hoặc dùng mũi tên để đổi vị trí từ trên xuống (cả trên điện thoại); công tắc bật/tắt ngay trên từng hàng. Khối đang ẩn hoặc chưa có dữ liệu vẫn giữ chỗ trong thứ tự nhưng không hiện.</p></div></header>
          <FooterBlockOrder ariaLabel="Thứ tự các khối ở cột giới thiệu chân trang" config={config} counts={counts} disabled={locked} meta={profileMeta} onChange={(next) => update("profileOrder", next)} onToggle={(show, value) => update(show, value)} order={config.profileOrder} />
        </section>

        <section className="admin-footer-settings__group" aria-labelledby="footer-menu-title">
          <header><Menu aria-hidden="true" size={17} /><div><h3 id="footer-menu-title">Menu chân trang</h3><p>Các nhóm menu nằm cạnh cột giới thiệu, thứ tự và nội dung chỉnh ở <Link href="/admin/menu?location=footer">Menu &amp; Điều hướng › Menu chân trang</Link>. {declared(counts.menuGroups, "cột")}</p></div></header>
          <div className="admin-footer-settings__switches">
            <AdminSwitch checked={config.showNavigation} description="Hiện các cột Menu chân trang giữa chân trang." disabled={locked} label="Menu chân trang" onChange={(value) => update("showNavigation", value)} />
          </div>
        </section>

        <section className="admin-footer-settings__group" aria-labelledby="footer-order-title">
          <header><GripVertical aria-hidden="true" size={17} /><div><h3 id="footer-order-title">Dải thông tin dưới menu</h3><p>Văn phòng, thanh toán và ứng dụng xếp từ trái sang phải theo thứ tự này (trên điện thoại: từ trên xuống, ngay sau cột giới thiệu và trước menu). Tài khoản ngân hàng, logo ngân hàng và mã QR nhận tiền nhập ở Thông tin doanh nghiệp.</p></div></header>
          <FooterBlockOrder ariaLabel="Thứ tự các nhóm ở dải thông tin chân trang" config={config} counts={counts} disabled={locked} meta={subGroupMeta} onChange={(next) => update("subOrder", next)} onToggle={(show, value) => update(show, value)} order={config.subOrder} />
        </section>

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
