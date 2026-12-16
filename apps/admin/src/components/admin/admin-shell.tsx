"use client";

import NextImage from "next/image";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AdminToastProvider } from "@/components/admin/ui/admin-feedback";
import { AdminConfirmProvider } from "@/components/admin/ui/admin-confirm-dialog";
import { AdminPermissionsProvider } from "@/components/admin/ui/admin-permissions";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Menu,
  SlidersHorizontal,
  X,
} from "lucide-react";
import { activeNavigationItem, activeSubPage, applyBranchSiteStatuses, canAccessNavigation, folderPathOf, groupItems, isNavigationFolder, navigationGroups, visibleNavigationEntries, type NavigationEntry, type NavigationFolder, type NavigationGroup, type NavigationItem } from "@/components/admin/admin-navigation";
import { customizeNavigation, type SidebarGroup, type SidebarPreferences } from "@/components/admin/sidebar-preferences";
import type { BranchSiteRegistry, BranchSiteStatusMap } from "@iorder/shared/server/settings/branch-sites.contract";
import { setBranchSites } from "@iorder/shared/server/shared/branch-site-paths";
import { SidebarNavigationContext, SidebarPreferencesProvider, useSidebarPreferences } from "@/components/admin/sidebar-preferences-provider";

import { LogoutButton } from "@/app/admin/(protected)/logout-button";
import { AccountPanel, type AccountTab } from "@/components/admin/account-panel";
import { LazyChristmasBrandDecor, LazyChristmasTopbarDecor } from "@/components/admin/christmas-decor-lazy";
import { AdminAvatar } from "@/components/admin/ui/admin-avatar";
import { AdminIconButton } from "@/components/admin/ui/admin-icon-button";
import { AdminLoadingBar } from "@/components/admin/ui/admin-loading-bar";
import { AdminPopover } from "@/components/admin/ui/admin-popover";
import { usePopoverDismiss } from "@/components/admin/ui/use-popover-dismiss";
import { adminPageBarActionsId, adminPageBarMetaId, observePanelHeader } from "@/components/admin/ui/admin-page-bar";
import { AdminVersionConflictBanner } from "@/components/admin/ui/admin-version-conflict";
import { CmsThemeProvider } from "@/components/admin/admin-theme-settings";
import { AdminGlobalSearch } from "@/components/admin/admin-global-search";
import type { AdminNotification } from "@iorder/shared/server/dashboard/notifications.contract";
import { AdminNotificationBell } from "@/components/admin/admin-notification-bell";
import { useWebsiteUrl } from "./website-origin-context";
import { hasCmsPermission } from "@iorder/shared/server/auth/permissions";

type Administrator = { fullName: string; username: string; email?: string | null; phone?: string | null; avatarUrl?: string | null; role: string; roleName?: string | null; permissions: string[] };

// Màn chỉnh sửa (tạo mới hoặc theo id) có header riêng kèm nút lưu/đóng nên không dùng thanh vị trí chung.
function isEditorRoute(pathname: string) {
  return pathname === "/admin/homepage" || /^\/admin\/branch-sites\/[^/]+\/seo$/.test(pathname) || /\/(moi|new)$/.test(pathname) || /\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(pathname) || pathname.startsWith("/admin/equipment/groups");
}

// Màn không thuộc mục nào của thanh bên. Màn con có trang cha kèm liên kết quay về (mục cuối là màn đang mở).
const extraPageCrumbs: Record<string, Array<{ label: string; href?: string }>> = {
  "/admin/appearance": [{ label: "Giao diện CMS" }],
  "/admin/branch-sites": [{ label: "Website nhánh" }],
  "/admin/forbidden": [{ label: "Không có quyền truy cập" }],
};

// Chỉ tên trang (kèm trang cha khi đang ở trang con, có link quay về); tên nhóm thanh bên không lặp lại ở đây.
function pageBarCrumbs(pathname: string, search: string, current: { group: NavigationGroup; entries: NavigationEntry[]; item: NavigationItem } | undefined): Array<{ label: string; href?: string }> {
  if (current) {
    const branchFolder = current.group.id === "branch-sites" ? current.entries.find((entry): entry is NavigationFolder => isNavigationFolder(entry) && entry.items.includes(current.item)) : undefined;
    const firstItem = branchFolder?.items.find((entry): entry is NavigationItem => !isNavigationFolder(entry));
    const prefix = branchFolder ? [{ label: branchFolder.label, href: firstItem && firstItem !== current.item ? firstItem.href : undefined }] : [];
    // Màn con của mục (Sản phẩm › Thiết bị, iOrder EV › Menu EV): tên mục dẫn về màn chính của mục, rồi tên màn con.
    const subPage = activeSubPage(pathname, search, current.item);
    const itemCrumb = { label: current.item.label, href: subPage?.label ? current.item.href : undefined };
    return [...prefix, ...(subPage?.label ? [itemCrumb, { label: subPage.label }] : [itemCrumb])];
  }
  return extraPageCrumbs[pathname] ?? [{ label: "iOrder CMS" }];
}

// Menu thả xuống dựng bằng <details>: bấm một mục trong menu thì đóng menu, kể cả khi mục đó trỏ về chính trang đang mở
// (khi đó đường dẫn không đổi nên usePopoverDismiss không tự đóng).
function closeMenu(event: { currentTarget: HTMLElement }) {
  event.currentTarget.closest("details")?.removeAttribute("open");
}

// Tài khoản cá nhân là panel trượt (AccountPanel), không còn là trang. Hai đường dẫn cũ vẫn mở được (dấu trang, liên kết cũ):
// mở panel đúng tab rồi chuyển về /admin.
function legacyAccountTab(pathname: string): AccountTab | null {
  if (pathname === "/admin/my-account") return "profile";
  if (pathname === "/admin/my-account/password") return "password";
  return null;
}

/**
 * Trạng thái cây điều hướng: nhóm/thư mục người này thấy (theo quyền, rồi áp tùy chỉnh thanh bên của trình duyệt: ẩn, ghim), mục đang chọn (khớp cụ thể nhất kể cả query), nhóm gập và thư mục mở.
 * Thư mục con (Website nhánh, từng nhánh, Cài đặt website) mặc định mở khi chứa mục đang chọn, gập khi không; bấm thì ghi đè lựa chọn đó.
 */
function useNavigationTree(administrator: Administrator, pathname: string, search: string, branchStatuses: BranchSiteStatusMap) {
  const [collapsedNavigationGroups, setCollapsedNavigationGroups] = useState<Set<string>>(() => new Set());
  const [folderOverrides, setFolderOverrides] = useState<Record<string, boolean>>({});
  const { preferences } = useSidebarPreferences();
  // Nhánh đã xóa (CMS › Website nhánh) biến khỏi thanh bên, nhánh đang tắt có nhãn “Tắt”.
  const permittedGroups: SidebarGroup[] = applyBranchSiteStatuses(navigationGroups, branchStatuses)
    .map((group) => ({ group: { ...group, action: group.action && canAccessNavigation(administrator, group.action) ? group.action : undefined }, entries: visibleNavigationEntries(administrator, group.items) }))
    .filter(({ group, entries }) => entries.length > 0 || group.action);
  const itemsOf = ({ group, entries }: SidebarGroup) => groupItems({ ...group, items: entries });
  // Mục khớp cụ thể nhất với URL (kể cả query: /admin/pages?type=ev sáng Trang nội dung EV chứ không sáng Trang nội dung). Tìm trên cây
  // đầy đủ trước khi áp tùy chỉnh, để mục của trang đang mở vẫn hiện dù đã bị ẩn.
  const activeHref = activeNavigationItem(pathname, search, permittedGroups.flatMap(itemsOf))?.href;
  const visibleGroups = customizeNavigation(permittedGroups, preferences, activeHref);
  const navigationCandidates = visibleGroups.flatMap((visible) => itemsOf(visible).map((item) => ({ group: visible.group, entries: visible.entries, item })));
  const currentNavigation = navigationCandidates.find(({ item }) => item.href === activeHref);
  const activeItem = currentNavigation?.item;
  const activeFolderIds = currentNavigation ? folderPathOf(currentNavigation.entries, currentNavigation.item) : [];
  const isFolderOpen = (id: string) => folderOverrides[id] ?? activeFolderIds.includes(id);

  // Mở trang thuộc nhóm đang gập (từ ô tìm kiếm, liên kết trong trang, nút Quay lại) thì mở nhóm đó ra, kẻo mục đang chọn bị giấu. Chỉ làm một lần cho mỗi
  // trang: người dùng gập nhóm lại khi vẫn ở trang đó thì được giữ nguyên.
  const [expandedForPath, setExpandedForPath] = useState<string | null>(null);
  const activeGroupId = currentNavigation?.group.id;
  const locationKey = search ? `${pathname}?${search}` : pathname;
  if (activeGroupId && expandedForPath !== locationKey) {
    setExpandedForPath(locationKey);
    if (collapsedNavigationGroups.has(activeGroupId)) setCollapsedNavigationGroups((current) => { const next = new Set(current); next.delete(activeGroupId); return next; });
    if (activeFolderIds.some((id) => folderOverrides[id] === false)) setFolderOverrides((current) => { const next = { ...current }; for (const id of activeFolderIds) delete next[id]; return next; });
  }

  function toggleNavigationFolder(id: string) {
    setFolderOverrides((current) => ({ ...current, [id]: !isFolderOpen(id) }));
  }

  return { permittedGroups, preferences, visibleGroups, activeItem, currentNavigation, activeFolderIds, isFolderOpen, toggleNavigationFolder, collapsedNavigationGroups, setCollapsedNavigationGroups };
}

type AdminShellProps = { administrator: Administrator; branchSites: BranchSiteRegistry; children: ReactNode; notifications: AdminNotification[]; sidebarPreferences: SidebarPreferences };

// Các phạm vi dùng chung của CMS bọc ngoài khung, để chính khung (thanh bên) cũng dùng được toast và tùy chỉnh thanh bên của tài khoản.
export function AdminShell({ branchSites, sidebarPreferences, ...props }: AdminShellProps) {
  // Nạp danh sách website nhánh (kể cả nhánh tạo ở CMS) vào khuôn đường dẫn ở trình duyệt trước khi vẽ thanh bên và màn bên trong:
  // đường dẫn, nhãn và thư mục của nhánh tính từ đó. Layout tải lại (router.refresh) sau khi tạo nhánh nên danh sách luôn mới.
  setBranchSites(branchSites.custom);
  return <AdminToastProvider><AdminPermissionsProvider actor={props.administrator}><AdminConfirmProvider><CmsThemeProvider><SidebarPreferencesProvider initial={sidebarPreferences}>
    <AdminShellFrame {...props} branchStatuses={branchSites.statuses} />
  </SidebarPreferencesProvider></CmsThemeProvider></AdminConfirmProvider></AdminPermissionsProvider></AdminToastProvider>;
}

function AdminShellFrame({ administrator, branchStatuses, children, notifications }: Omit<AdminShellProps, "sidebarPreferences" | "branchSites"> & { branchStatuses: BranchSiteStatusMap }) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const websiteUrl = useWebsiteUrl();
  const router = useRouter();
  usePopoverDismiss();
  const [accountTab, setAccountTab] = useState<AccountTab | null>(null);
  const pathAccountTab = legacyAccountTab(pathname);
  const [openedForPath, setOpenedForPath] = useState<string | null>(null);
  if (pathAccountTab && openedForPath !== pathname) { setOpenedForPath(pathname); setAccountTab(pathAccountTab); }
  else if (!pathAccountTab && openedForPath !== null) setOpenedForPath(null);
  useEffect(() => { if (pathAccountTab) router.replace("/admin"); }, [pathAccountTab, router]);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [mobileNavigationPath, setMobileNavigationPath] = useState<string | null>(null);
  const isMobileNavigationOpen = mobileNavigationPath === pathname;
  const [sidebarTooltip, setSidebarTooltip] = useState<{ label: string; top: number } | null>(null);
  // Thanh dọc đánh dấu mục đang chọn: trượt tới mục mới (ngay khi bấm, rồi theo trang thật sự mở). Đặt vị trí bằng
  // style trực tiếp (không qua state) vì chỉ là hiệu ứng; ẩn khi thanh bên thu gọn hoặc nhóm chứa mục đang gập.
  const navigationRef = useRef<HTMLElement>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);
  function placeIndicator(link: HTMLElement | null) {
    const nav = navigationRef.current;
    const indicator = indicatorRef.current;
    if (!nav || !indicator) return;
    if (!link || isSidebarCollapsed || link.closest("[hidden]") || !link.offsetHeight) { delete indicator.dataset.visible; return; }
    const top = link.getBoundingClientRect().top - nav.getBoundingClientRect().top;
    indicator.style.transform = `translateY(${top}px)`;
    indicator.style.height = `${link.offsetHeight}px`;
    indicator.dataset.visible = "";
    // Lần đầu đặt thẳng vào chỗ (không trượt từ đầu thanh bên); từ đó mới bật chuyển động.
    if (!("ready" in indicator.dataset)) requestAnimationFrame(() => { indicator.dataset.ready = ""; });
  }
  useEffect(() => {
    const nav = navigationRef.current;
    if (!nav) return;
    const update = () => placeIndicator(nav.querySelector<HTMLElement>(".admin-navigation__link--active"));
    update();
    // Nhóm phía trên mở/gập, cỡ chữ đổi… làm mục đang chọn dịch chỗ: đo lại.
    const observer = new ResizeObserver(update);
    observer.observe(nav);
    return () => observer.disconnect();
  });
  const { permittedGroups, preferences, visibleGroups, activeItem, currentNavigation, activeFolderIds, isFolderOpen, toggleNavigationFolder, collapsedNavigationGroups, setCollapsedNavigationGroups } = useNavigationTree(administrator, pathname, search, branchStatuses);

  function toggleMobileNavigation() {
    if (!isMobileNavigationOpen) {
      const activeGroupId = currentNavigation?.group.id;
      setIsSidebarCollapsed(false);
      setCollapsedNavigationGroups(new Set(visibleGroups.filter(({ group }) => group.id !== activeGroupId).map(({ group }) => group.id)));
    }
    setMobileNavigationPath(isMobileNavigationOpen ? null : pathname);
  }

  function toggleNavigationGroup(groupId: string) {
    setCollapsedNavigationGroups(current => {
      const next = new Set(current);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  }

  function renderNavigationEntries(entries: NavigationEntry[]): ReactNode {
    return entries.map((entry) => isNavigationFolder(entry) ? renderNavigationFolder(entry) : renderNavigationLink(entry));
  }

  function renderNavigationLink(item: NavigationItem) {
    const active = item === activeItem;
    const ItemIcon = item.icon;
    return <Link aria-current={active ? "page" : undefined} aria-label={isSidebarCollapsed ? item.label : undefined} className={active ? "admin-navigation__link admin-navigation__link--active" : "admin-navigation__link"} href={item.href} key={item.href} onBlur={() => setSidebarTooltip(null)} onFocus={(event) => showSidebarTooltip(item.label, event.currentTarget)} onMouseEnter={(event) => showSidebarTooltip(item.label, event.currentTarget)} onMouseLeave={() => setSidebarTooltip(null)}>
      <span aria-hidden="true" className="admin-navigation__item-icon"><ItemIcon size={16} /></span><span className="admin-navigation__label">{item.label}</span>{item.hint ? <span className="admin-navigation__hint">{item.hint}</span> : null}
    </Link>;
  }

  // Thư mục: nút gập/mở cùng cỡ với một mục, các mục con thụt vào một cấp có vạch dọc. Thư mục chứa mục đang chọn tô màu nhấn
  // (kể cả khi đang gập) để vẫn thấy mình đang ở nhánh nào.
  function renderNavigationFolder(folder: NavigationFolder) {
    const open = isFolderOpen(folder.id);
    const current = activeFolderIds.includes(folder.id);
    const FolderIcon = folder.icon;
    const label = `${folder.label}${folder.hint ? ` (${folder.hint})` : ""}${folder.badge ? `, ${folder.badge.toLowerCase()}` : ""}`;
    return <div className="admin-navigation__folder" key={folder.id}>
      <button aria-controls={`admin-navigation-folder-${folder.id}`} aria-expanded={open} aria-label={isSidebarCollapsed ? `${open ? "Gập" : "Mở"} ${label}` : undefined} className={current ? "admin-navigation__folder-toggle admin-navigation__folder-toggle--current" : "admin-navigation__folder-toggle"} onBlur={() => setSidebarTooltip(null)} onClick={() => toggleNavigationFolder(folder.id)} onFocus={(event) => showSidebarTooltip(label, event.currentTarget)} onMouseEnter={(event) => showSidebarTooltip(label, event.currentTarget)} onMouseLeave={() => setSidebarTooltip(null)} type="button">
        <span aria-hidden="true" className="admin-navigation__item-icon"><FolderIcon size={16} /></span>
        <span className="admin-navigation__label">{folder.label}</span>
        {folder.hint ? <span className="admin-navigation__hint">{folder.hint}</span> : null}
        {folder.badge ? <span className="admin-navigation__badge">{folder.badge}</span> : null}
        <ChevronDown aria-hidden="true" className="admin-navigation__folder-chevron" size={14} />
      </button>
      <div className="admin-navigation__folder-items" hidden={!open} id={`admin-navigation-folder-${folder.id}`}>{renderNavigationEntries(folder.items)}</div>
    </div>;
  }

  // Nút nhỏ cạnh tên nhóm (Website nhánh › “+”): sáng khi đang ở màn của nó.
  function renderGroupAction(action: NonNullable<NavigationGroup["action"]>) {
    const ActionIcon = action.icon;
    const active = action === activeItem;
    return <Link aria-current={active ? "page" : undefined} aria-label={action.actionLabel} className={active ? "admin-navigation__group-action admin-navigation__group-action--active" : "admin-navigation__group-action"} href={action.href} title={action.actionLabel}><ActionIcon aria-hidden="true" size={14} /></Link>;
  }

  // Thanh bên thu gọn hay mở rộng đều giữ cùng cấu trúc nhóm: bấm nút nhóm thì gập/mở nhóm đó.
  function openNavigationGroup(groupId: string) {
    toggleNavigationGroup(groupId);
  }

  function showSidebarTooltip(label: string, target: HTMLElement) {
    if (!isSidebarCollapsed) return;
    const rect = target.getBoundingClientRect();
    setSidebarTooltip({ label, top: rect.top + rect.height / 2 });
  }

  // Lối tắt "Kiểm tra xuất bản" cùng quyền với mục trên thanh bên (settings.view), không dẫn người khác tới trang cấm.
  const canCheckPublishing = hasCmsPermission(administrator, "settings.view");

  return <><AdminLoadingBar />
    <div className={["admin-shell", isSidebarCollapsed ? "admin-shell--collapsed" : "", isMobileNavigationOpen ? "admin-shell--mobile-navigation-open" : ""].filter(Boolean).join(" ")}>
      <header className="admin-topbar">
        <button aria-controls="admin-mobile-navigation" aria-expanded={isMobileNavigationOpen} aria-label={isMobileNavigationOpen ? "Đóng điều hướng" : "Mở điều hướng"} className="admin-mobile-navigation-toggle" onClick={toggleMobileNavigation} type="button">
          {isMobileNavigationOpen ? <X aria-hidden="true" size={19} /> : <Menu aria-hidden="true" size={19} />}
        </button>
        <AdminGlobalSearch />
        <LazyChristmasTopbarDecor />
        <a aria-label="Xem website (mở trong tab mới)" className="admin-topbar__view-site" href={websiteUrl("/")} rel="noreferrer" target="_blank"><span>Xem website</span><ExternalLink aria-hidden="true" size={14} /></a>
        <div className="admin-topbar__account">
          <AdminNotificationBell canCheckPublishing={canCheckPublishing} initial={notifications} />
          <AdminPopover
            className="admin-account-menu"
            label="Mở menu tài khoản"
            trigger={<>
              <AdminAvatar avatarUrl={administrator.avatarUrl} fullName={administrator.fullName} size={32} />
              <span><strong>{administrator.fullName}</strong><small>{administrator.roleName ?? administrator.role}</small></span>
              <ChevronDown aria-hidden="true" className="admin-account-menu__chevron" size={16} />
            </>}
          >
            <div className="admin-header-popover admin-header-popover--account">
              <button className="admin-account-menu__identity" onClick={(event) => { closeMenu(event); setAccountTab("profile"); }} type="button">
                <AdminAvatar avatarUrl={administrator.avatarUrl} fullName={administrator.fullName} size={36} />
                <span><strong>{administrator.fullName}</strong><small>{administrator.email || administrator.username}</small></span>
              </button>
              <button onClick={(event) => { closeMenu(event); setAccountTab("profile"); }} type="button">Thông tin cá nhân</button>
              <button onClick={(event) => { closeMenu(event); setAccountTab("password"); }} type="button">Đổi mật khẩu</button>
              <Link href="/admin/appearance" onClick={closeMenu}>Giao diện CMS</Link>
              <div><LogoutButton /></div>
            </div>
          </AdminPopover>
        </div>
      </header>
      <AccountPanel administrator={administrator} onClose={() => setAccountTab(null)} onTabChange={setAccountTab} tab={accountTab} />

      <div className="admin-shell__body">
        <aside className="admin-sidebar" id="admin-mobile-navigation">
          <Link aria-label="Trang tổng quan iOrder CMS" className="admin-brand" href="/admin">
            <NextImage alt="iOrder" className="admin-brand__logo admin-brand__logo--full" height={47} preload src="/brand/iorder-logo-dark.png" width={140} />
            <span className="admin-brand__edition">CMS</span>
            <LazyChristmasBrandDecor />
            <NextImage alt="" aria-hidden="true" className="admin-brand__logo admin-brand__logo--mark" height={42} preload src="/brand/iorder-logo-mark-dark.png" width={42} />
          </Link>
          <AdminIconButton
            aria-expanded={!isSidebarCollapsed}
            aria-label={isSidebarCollapsed ? "Mở rộng thanh điều hướng" : "Thu gọn thanh điều hướng"}
            className="admin-sidebar-toggle"
            onClick={() => { setIsSidebarCollapsed(value => !value); setSidebarTooltip(null); }}
          >
            {isSidebarCollapsed ? <ChevronRight aria-hidden="true" size={18} /> : <ChevronLeft aria-hidden="true" size={18} />}
          </AdminIconButton>
          <div className="admin-sidebar__scroll">
          <nav aria-label="Điều hướng quản trị" className={preferences.showHints ? "admin-navigation" : "admin-navigation admin-navigation--no-hints"} onClick={(event) => {
            if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            const link = event.target instanceof Element ? event.target.closest<HTMLElement>(".admin-navigation__link") : null;
            if (link) placeIndicator(link);
          }} ref={navigationRef}>
            <span aria-hidden="true" className="admin-navigation__indicator" ref={indicatorRef} />
            {visibleGroups.map(({ group, entries }) => {
              const isGroupCollapsed = collapsedNavigationGroups.has(group.id);
              const GroupIcon = group.icon;
              const groupClassName = [
                "admin-navigation__group",
                isGroupCollapsed ? "admin-navigation__group--collapsed" : "",
              ].filter(Boolean).join(" ");
              return <section className={groupClassName} data-group={group.id} key={group.id}>
                <button
                  aria-controls={`admin-navigation-group-${group.id}`}
                  aria-expanded={!isGroupCollapsed}
                  aria-label={isSidebarCollapsed ? `${isGroupCollapsed ? "Mở" : "Gập"} nhóm ${group.label}` : undefined}
                  className="admin-navigation__group-toggle"
                  onClick={() => openNavigationGroup(group.id)}
                  onBlur={() => setSidebarTooltip(null)}
                  onFocus={(event) => showSidebarTooltip(group.label, event.currentTarget)}
                  onMouseEnter={(event) => showSidebarTooltip(group.label, event.currentTarget)}
                  onMouseLeave={() => setSidebarTooltip(null)}
                  type="button"
                >
                  <GroupIcon aria-hidden="true" size={15} />
                  <span>{group.label}</span>
                  <ChevronDown aria-hidden="true" size={14} />
                </button>
                {group.action ? renderGroupAction(group.action) : null}
                <div className="admin-navigation__items" hidden={isGroupCollapsed} id={`admin-navigation-group-${group.id}`}>
                  {renderNavigationEntries(entries)}
                </div>
              </section>;
            })}
          </nav>
          </div>
          <Link aria-label={isSidebarCollapsed ? "Tùy chỉnh thanh bên" : undefined} className="admin-sidebar__customize" href="/admin/appearance#sidebar" onBlur={() => setSidebarTooltip(null)} onFocus={(event) => showSidebarTooltip("Tùy chỉnh thanh bên", event.currentTarget)} onMouseEnter={(event) => showSidebarTooltip("Tùy chỉnh thanh bên", event.currentTarget)} onMouseLeave={() => setSidebarTooltip(null)}>
            <SlidersHorizontal aria-hidden="true" size={15} /><span>Tùy chỉnh thanh bên</span>
          </Link>
        </aside>
        {isMobileNavigationOpen ? <button aria-label="Đóng điều hướng" className="admin-mobile-navigation-backdrop" onClick={() => setMobileNavigationPath(null)} type="button" /> : null}
        {sidebarTooltip ? <span className="admin-sidebar-tooltip" role="tooltip" style={{ top: sidebarTooltip.top }}>{sidebarTooltip.label}</span> : null}

        <div className="admin-shell__main">
        <div className="admin-shell__content">
          {isEditorRoute(pathname) ? null : <div className="admin-page-bar admin-panel-header" ref={observePanelHeader}>
            <div className="admin-page-bar__title">
              <nav aria-label="Vị trí hiện tại" className="admin-page-bar__crumbs">{pageBarCrumbs(pathname, search, currentNavigation).map((crumb, index, all) => <span aria-current={index === all.length - 1 ? "page" : undefined} key={crumb.label}>{crumb.href && index < all.length - 1 ? <Link href={crumb.href}>{crumb.label}</Link> : crumb.label}{index < all.length - 1 ? <ChevronRight aria-hidden="true" size={14} /> : null}</span>)}</nav>
              <span className="admin-page-bar__meta" id={adminPageBarMetaId} />
            </div>
            <div className="admin-page-bar__actions" id={adminPageBarActionsId} />
          </div>}
          {/* Vùng cuộn duy nhất của nội dung: thanh tiêu đề trang đứng yên phía trên. */}
          <div className="admin-shell__scroll">
            <AdminVersionConflictBanner />
            <SidebarNavigationContext.Provider value={permittedGroups}>{children}</SidebarNavigationContext.Provider>
          </div>
        </div>
        </div>
      </div>
    </div>
  </>;
}
