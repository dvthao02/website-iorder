"use client";

import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";

import { branchAdminHref, branchNewPageHref, type BranchAdminTab } from "@/lib/branch-admin";
import { withEditorFrom } from "@/lib/editor-context";
import type { AdminPageListItem } from "@iorder/shared/server/pages/pages.contract";
import type { NavigationTarget } from "@iorder/shared/server/navigation/navigation.contract";
import type { BranchSiteFrame } from "@iorder/shared/server/settings/branch-site-frame.contract";
import { branchSiteConfig, type BranchSiteId } from "@iorder/shared/server/shared/branch-site-paths";
import { BranchFrameFields, branchFrameFields, branchGroupLabels, branchGroupPart, useBranchFrameForm, type BranchAppearancePart, type BranchFrameFieldKey } from "./branch-frame-form";
import { BranchSetupChecklist, type BranchSetupStep } from "./branch-setup-checklist";
import { SettingsDetailPage } from "./settings-detail-page";
import { AdminButton } from "./ui/admin-button";
import { AdminEditPanel, AdminSettingsSheet, useAdminEditPanel, type AdminSettingsGroup } from "./ui/admin-edit-panel";
import { AdminNotice } from "./ui/admin-feedback";
import { AdminMediaSummary } from "./ui/admin-media-summary";
import { AdminPageBarActions } from "./ui/admin-page-bar";
import { AdminRouteTabs } from "./ui/admin-route-tabs";
import { useAdminPermissions } from "./ui/admin-permissions";
import { useWebsiteUrl } from "./website-origin-context";

const fields = branchFrameFields;

type BranchSiteSetup = ReturnType<typeof branchSiteConfig>;
type BranchFrameState = ReturnType<typeof useBranchFrameForm>;
type SavedFrame = ReturnType<BranchFrameState["getSavedValue"]>;
type FrameValidation = BranchFrameState["validation"];

const linkValue = (label: string | null, url: string | null) => label && url ? <span>{label} <span className="admin-text-muted">→ {url}</span></span> : null;

/** Các nhóm cài đặt của phần đang xem (Header: thương hiệu, đầu trang; Footer: chân trang, mạng xã hội & nút nổi). */
function appearanceGroups(context: { part: BranchAppearancePart; site: BranchSiteSetup; saved: SavedFrame; validation: FrameValidation; menuAnchor: string; menuCounts: { header: number; footer: number } }): AdminSettingsGroup[] {
  const { site, saved, validation, menuAnchor, menuCounts } = context;
  const byPart: Record<BranchAppearancePart, AdminSettingsGroup[]> = {
    header: [
      {
        title: "Thương hiệu",
        description: `Logo và tên ở đầu, cuối mọi trang của website ${site.shortName}. Chưa có logo riêng thì website hiện tên thương hiệu.`,
        rows: [
          { label: fields.brandName.label, field: validation.props("brandName").id, value: saved.brandName },
          { label: fields.logoMediaId.label, field: validation.props("logoMediaId").id, value: saved.logoMediaId ? <AdminMediaSummary label="Đã chọn logo" mediaId={saved.logoMediaId} /> : null, empty: "Chưa chọn, website hiện tên thương hiệu" },
          { label: fields.faviconMediaId.label, field: validation.props("faviconMediaId").id, value: saved.faviconMediaId ? <AdminMediaSummary label="Đã chọn biểu tượng" mediaId={saved.faviconMediaId} /> : null, empty: "Dùng biểu tượng của website chính" },
        ],
      },
      {
        title: "Đầu trang",
        description: <>Menu sửa ở <a className="admin-link" href={menuAnchor}>Menu đầu trang {site.shortName}</a> bên dưới ({menuCounts.header} mục).</>,
        rows: [
          { label: "Ô logo iOrder", field: "branch-show-parent-logo", value: saved.showParentLogo ? (saved.parentLogoMediaId ? <AdminMediaSummary label="Logo iOrder riêng" mediaId={saved.parentLogoMediaId} /> : "Hiện logo của website chính") : "Đã tắt, chỉ còn liên kết chữ trong menu điện thoại" },
          { label: "Nút nổi bật", field: validation.props("ctaLabel").id, value: linkValue(saved.ctaLabel, saved.ctaUrl), empty: "Chưa nhập, header không có nút" },
          { label: "Liên kết về iOrder", field: validation.props("backLabel").id, value: linkValue(saved.backLabel, saved.backUrl) },
        ],
      },
    ],
    footer: [
      {
        title: "Chân trang",
        description: <>Cột menu sửa ở <a className="admin-link" href={menuAnchor}>Menu chân trang {site.shortName}</a> bên dưới ({menuCounts.footer} mục). Địa chỉ, mạng xã hội lấy từ Thông tin doanh nghiệp.</>,
        rows: [
          { label: fields.description.label, field: validation.props("description").id, value: saved.description, empty: "Chưa nhập, chân trang không có mô tả" },
          { label: fields.hotline.label, field: validation.props("hotline").id, value: saved.hotline, empty: "Dùng hotline ở Thông tin website" },
          { label: fields.email.label, field: validation.props("email").id, value: saved.email, empty: "Dùng email ở Thông tin website" },
          { label: "Dòng bản quyền", field: validation.props("copyrightName").id, value: `© ${new Date().getFullYear()} ${saved.copyrightName}` },
        ],
      },
      {
        title: "Mạng xã hội & nút nổi",
        description: "Để trống thì dùng liên kết của website chính (Cài đặt website › Liên kết ngoài); nhập thì chỉ đổi ở website nhánh, không ảnh hưởng website chính.",
        rows: [
          { label: fields.facebookUrl.label, field: validation.props("facebookUrl").id, value: saved.facebookUrl, empty: "Dùng của website chính" },
          { label: fields.zaloUrl.label, field: validation.props("zaloUrl").id, value: saved.zaloUrl, empty: "Dùng của website chính" },
          { label: fields.youtubeUrl.label, field: validation.props("youtubeUrl").id, value: saved.youtubeUrl, empty: "Dùng của website chính" },
          { label: "Nút liên hệ nổi", field: "branch-floating-actions", value: saved.showFloatingActions ? "Hiện ở góc màn hình" : "Đã tắt" },
        ],
      },
    ],
  };
  return byPart[context.part];
}

// Bấm một dòng chỉ mở khung sửa của nhóm đó; nút Chỉnh sửa trên đầu mở mọi nhóm của tab đang xem.
function fieldGroups(validation: FrameValidation) {
  return new Map<string, string>([["brandName", "brand"], ["logoMediaId", "brand"], ["faviconMediaId", "brand"], ["showParentLogo", "parent"], ["backLabel", "parent"], ["ctaLabel", "cta"], ["description", "footer"], ["hotline", "footer"], ["email", "footer"], ["copyrightName", "footer"], ["facebookUrl", "social"], ["zaloUrl", "social"], ["youtubeUrl", "social"], ["showFloatingActions", "social"]].map(([key, group]) => [key === "showParentLogo" ? "branch-show-parent-logo" : key === "showFloatingActions" ? "branch-floating-actions" : validation.props(key as BranchFrameFieldKey).id, group]));
}

function branchSetupSteps(context: { site: BranchSiteSetup; siteId: BranchSiteId; homePage: AdminPageListItem | undefined; saved: SavedFrame; canCreatePage: boolean; canMenu: boolean; canUpdate: boolean; tab: BranchSiteTab; part: BranchAppearancePart; menuAnchor: string; menuCounts: { header: number; footer: number }; openLogo: () => void }): BranchSetupStep[] {
  const { site, siteId, homePage, saved, canCreatePage, canMenu, canUpdate, tab, part, menuAnchor, menuCounts, openLogo } = context;
  return [
    { key: "home", title: `Tạo trang chủ ${site.shortName}`, hint: `Trang có đường dẫn ${site.homeSlug} là nội dung khách thấy khi mở ${site.path}.`, done: Boolean(homePage), action: canCreatePage ? { label: "Tạo trang chủ", href: branchNewPageHref(site, true) } : null },
    { key: "publish", title: "Xuất bản trang chủ", hint: homePage ? `Chưa xuất bản thì khách mở ${site.path} chỉ thấy trang không tồn tại.` : "Làm sau khi tạo trang chủ.", done: homePage?.status === "published", action: homePage ? { label: "Mở trang chủ", href: withEditorFrom(`/admin/pages/${homePage.id}`, siteId) } : null },
    { key: "logo", title: "Thêm logo", hint: "Chưa có logo thì đầu trang chỉ hiện tên thương hiệu.", optional: true, done: Boolean(saved.logoMediaId), action: !canUpdate ? null : tab === "appearance" && part === "header" ? { label: "Chọn logo", onClick: openLogo } : { label: "Chọn logo", href: `${branchAdminHref(site, "appearance")}&part=header` } },
    { key: "menu", title: "Thêm menu đầu trang", hint: "Trang chủ, Sản phẩm, Liên hệ… để khách đi tiếp; chưa có thì đầu trang chỉ có logo.", done: menuCounts.header > 0, action: canMenu ? { label: "Thêm menu", href: `${branchAdminHref(site, "appearance")}&part=header${menuAnchor}` } : null },
  ];
}

const branchSiteDescription = (site: BranchSiteSetup) => `Website nhánh ${site.name} tại ${site.path}: trang${site.hasProducts ? ", sản phẩm" : ""}, header, chân trang và menu riêng, không dùng của website chính. Mỗi trang${site.hasProducts ? " và sản phẩm" : ""} có màn sửa, đường dẫn và trạng thái xuất bản riêng.`;
const editPanelTitle = (focusGroup: string | null, part: BranchAppearancePart, site: BranchSiteSetup) => focusGroup ? `Sửa ${branchGroupLabels[focusGroup]}` : `Sửa ${part === "header" ? "Header" : "Footer"} website ${site.name}`;

function BranchDisabledNotice({ site }: { site: BranchSiteSetup }) {
  return <AdminNotice tone="warning">Website nhánh này đang tắt: khách mở {site.path} được đưa về trang chủ iOrder.vn và trang{site.hasProducts ? ", sản phẩm" : ""} của nhánh không có trong sitemap. Bạn vẫn sửa và xem trước được; bật lại ở <Link href="/admin/branch-sites">Website nhánh</Link>.</AdminNotice>;
}

function BranchSettingsNotice({ canCreatePage, site }: { canCreatePage: boolean; site: BranchSiteSetup }) {
  return <AdminNotice tone="info">Cài đặt website {site.shortName} là tiêu đề, mô tả trên Google và ảnh chia sẻ của trang chủ {site.path}. Chưa có trang chủ (đường dẫn {site.homeSlug}).{canCreatePage ? <> <Link className="admin-link" href={branchNewPageHref(site, true)}>Tạo trang chủ {site.shortName}</Link></> : null}</AdminNotice>;
}

export type BranchSiteTab = BranchAdminTab;
export type { BranchAppearancePart };

/**
 * CMS › Website nhánh › <nhánh>: màn chính của một website nhánh (vd. iOrder EV ở /ev). Mỗi phần là một mục thanh bên (?tab=): Trang website
 * (trang CMS có slug bằng mã nhánh hoặc mang tiền tố nhánh, mỗi dòng mở màn sửa riêng với ?from=<mã>) | Giao diện & điều hướng (thương hiệu,
 * header, chân trang, hai menu riêng) | Cài đặt website (SEO trang chủ nhánh). Sản phẩm của nhánh là màn thiết bị lọc theo nhánh (?site=<mã>).
 */

export function BranchSiteManager({ disabled = false, menuEditor, pagesList, part = "header", targets = [], initial, initialVersion, pages, menuCounts, siteId, tab }: { disabled?: boolean; menuEditor?: ReactNode; pagesList?: ReactNode; part?: BranchAppearancePart; targets?: NavigationTarget[]; siteId: BranchSiteId; tab: BranchSiteTab; initial: BranchSiteFrame; initialVersion: number; pages: AdminPageListItem[]; menuCounts: { header: number; footer: number } }) {
  const site = branchSiteConfig(siteId);
  const { can } = useAdminPermissions();
  const canCreatePage = can("pages.create");
  const websiteUrl = useWebsiteUrl();
  const state = useBranchFrameForm({ siteId, part, initial, initialVersion });
  const { busy, uploading, isDirty, canUpdate, validation, getSavedValue } = state;
  const panel = useAdminEditPanel({ busy, dirty: isDirty, discard: state.discard });
  const save = (event: FormEvent<HTMLFormElement>) => state.save(event, () => panel.finish());
  const saved = getSavedValue();
  const menuAnchor = `#branch-${siteId}-menu`;
  const groups = appearanceGroups({ part, site, saved, validation, menuAnchor, menuCounts });
  const fieldGroup = fieldGroups(validation);
  const [focusGroup, setFocusGroup] = useState<string | null>(null);
  const openEdit = (field?: string) => { setFocusGroup((field ? fieldGroup.get(field) : undefined) ?? null); panel.open(field); };
  const showGroup = (key: string) => (focusGroup === null ? branchGroupPart[key] === part : focusGroup === key);
  const allGroupsShown = focusGroup === null;
  const appearanceTabs = [{ label: "Header", value: "header" as const, href: `${branchAdminHref(site, "appearance")}&part=header` }, { label: "Footer", value: "footer" as const, href: `${branchAdminHref(site, "appearance")}&part=footer` }];

  const homePage = pages.find((page) => page.slug === site.homeSlug);
  const canMenu = can("navigation.view");
  const setupSteps = branchSetupSteps({ site, siteId, homePage, saved, canCreatePage, canMenu, canUpdate, tab, part, menuAnchor, menuCounts, openLogo: () => openEdit(validation.props("logoMediaId").id) });
  const setup = disabled ? null : <BranchSetupChecklist siteId={siteId} siteName={site.shortName} steps={setupSteps} />;
  const openSite = homePage?.status === "published" ? <AdminButton href={websiteUrl(site.path)} leadingIcon={<ExternalLink aria-hidden="true" size={16} />} target="_blank" variant="secondary">Mở website {site.shortName}</AdminButton> : null;
  return <SettingsDetailPage bare className="admin-footer-settings" description={branchSiteDescription(site)} title={`Website ${site.name}`}>
    {tab === "appearance" ? <AdminRouteTabs ariaLabel={`Các phần của Giao diện & điều hướng ${site.shortName}`} items={appearanceTabs} value={part} /> : null}
    <div className="admin-footer-settings__layout">
      {disabled ? <BranchDisabledNotice site={site} /> : null}
      {tab === "pages" ? <>
        {openSite ? <AdminPageBarActions>{openSite}</AdminPageBarActions> : null}
        {setup}
        {pagesList}
      </> : null}
      {tab === "appearance" ? <>
        {setup}
        <AdminSettingsSheet canEdit={canUpdate} groups={groups} id={`branch-site-${siteId}`} onEdit={openEdit} stacked />
        {menuEditor ? <section className="scroll-mt-4" id={menuAnchor.slice(1)}>{menuEditor}</section> : null}
      </> : null}
      {/* Đã có trang chủ thì tab này chuyển thẳng sang SEO & xuất bản trang chủ (xem page.tsx); tới đây nghĩa là chưa có trang chủ. */}
      {tab === "settings" ? <BranchSettingsNotice canCreatePage={canCreatePage} site={site} /> : null}
      <AdminEditPanel busy={busy} canUpdate={canUpdate} dirty={isDirty} id={`branch-site-${siteId}-editor`} isOpen={panel.isOpen} note="Chưa đăng cho tới khi bấm “Lưu cài đặt”." onCancel={() => void panel.cancel()} onSubmit={save} pending={uploading} saveLabel="Lưu cài đặt" size="md" title={editPanelTitle(focusGroup, part, site)}>
        {validation.summary}
        <BranchFrameFields showGroup={showGroup} state={state} targets={targets} withTitles={allGroupsShown} />
      </AdminEditPanel>
    </div>
  </SettingsDetailPage>;
}
