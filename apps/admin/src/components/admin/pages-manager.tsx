"use client";

import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import { Eye, Pencil, Plus } from "lucide-react";

import type { AdminListPage as AdminListResult } from "@iorder/shared/server/shared/admin-list.contract";
import { getFixedWebsitePage, isListingPageSlug, type AdminPageListItem as AdminPage } from "@iorder/shared/server/pages/pages.contract";
import { pagePublicPath } from "@iorder/shared/server/shared/content-paths";
import { branchOfPageSlug, branchSiteConfig, isBranchSiteId, type BranchSiteId } from "@iorder/shared/server/shared/branch-site-paths";
import { branchNewPageHref } from "@/lib/branch-admin";
import type { ContentStateAction } from "@iorder/shared/server/shared/content-version";
import { AdminButton } from "@/components/admin/ui/admin-button";
import { AdminCard } from "@/components/admin/ui/admin-card";
import { AdminContentActions } from "@/components/admin/ui/admin-content-actions";
import { AdminDataTable, type AdminDataTableColumn } from "@/components/admin/ui/admin-data-table";
import { AdminStatusBadge, type AdminFeedbackTone } from "@/components/admin/ui/admin-feedback";
import { AdminFilterBar, type AdminFilterChip } from "@/components/admin/ui/admin-filter-bar";
import { AdminFilterTabs } from "@/components/admin/ui/admin-filter-tabs";
import { AdminListHeader } from "@/components/admin/ui/admin-list-header";
import { AdminListPage } from "@/components/admin/ui/admin-list-page";
import { AdminSearchField } from "@/components/admin/ui/admin-search-field";
import { AdminPagination } from "@/components/admin/ui/admin-pagination";
import { ContentBulkBar, useRowSelection } from "@/components/admin/ui/content-bulk-bar";
import { useListNavigation } from "@/components/admin/ui/use-list-navigation";
import { listingPageModuleHref, listingPageModuleLabel } from "@/lib/listing-pages";
import { useWebsiteUrl } from "./website-origin-context";

type PageStatus = AdminPage["status"];
type MainPageType = "all" | "standard" | "listing" | "custom";
/** Loại trang của website chính, hoặc mã website nhánh (danh sách trang riêng của nhánh đó). */
export type StaticPageType = MainPageType | BranchSiteId;
const statusLabels: Record<PageStatus, string> = { draft: "Bản nháp", review: "Chờ duyệt", scheduled: "Hẹn giờ", published: "Đã xuất bản", archived: "Lưu trữ" };
const typeTabs: Array<{ value: MainPageType; label: string }> = [
  { value: "all", label: "Tất cả" },
  { value: "standard", label: "Trang có sẵn" },
  { value: "listing", label: "Trang danh sách tự động" },
  { value: "custom", label: "Trang tự tạo" },
];
const emptyMessages: Record<MainPageType, string> = {
  all: "Chưa có trang nào.",
  standard: "Chưa có trang có sẵn nào.",
  listing: "Chưa có trang danh sách tự động nào.",
  custom: "Chưa có trang tự tạo. Hãy tạo trang mới, sau đó thêm trang vào Menu để khách truy cập.",
};
const emptyMessage = (type: StaticPageType) => {
  if (!isBranchSiteId(type)) return emptyMessages[type];
  const site = branchSiteConfig(type);
  return `Chưa có trang nào cho website ${site.name}. Bấm “Tạo trang ${site.shortName}”: trang có đường dẫn ${site.homeSlug} là trang chủ ${site.path}, đường dẫn bắt đầu bằng ${site.slugPrefix} nằm dưới ${site.path}.`;
};
const dateFormatter = new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeZone: "Asia/Ho_Chi_Minh" });

function getPublicPath(page: AdminPage) { return pagePublicPath(page.slug); }
const isCustomPage = (page: AdminPage) => !getFixedWebsitePage(page.slug);

// Server tự đọc trang đầy đủ (kèm khối) rồi lưu với trạng thái mới; danh sách không cần giữ khối.
function pageStateRequest(page: AdminPage, action: ContentStateAction) {
  return { method: "PATCH" as const, url: `/api/v1/admin/pages/${page.id}`, body: { action, expectedVersion: page.draftVersion } };
}

// Loại trang, một dòng: trang danh sách kèm module cấp nội dung (bấm để sang module đó).
function PageKind({ page }: { page: AdminPage }) {
  if (isListingPageSlug(page.slug)) return <span className="admin-page-kind">Danh sách tự động <span aria-hidden="true">·</span> <Link href={listingPageModuleHref[page.slug]} title={`Nội dung lấy từ ${listingPageModuleLabel[page.slug]}`}>{listingPageModuleLabel[page.slug]}</Link></span>;
  // Bảng của website nhánh chỉ có trang của nhánh đó: ghi trang chủ hay trang con thay vì lặp tên nhánh ở mọi dòng.
  const branch = branchOfPageSlug(page.slug);
  return <span className="admin-page-kind">{branch ? (page.slug === branch.homeSlug ? `Trang chủ ${branch.path}` : "Trang con") : isCustomPage(page) ? "Tự tạo" : "Có sẵn"}</span>;
}

// Trang có sẵn (đường dẫn thuộc code): chỉ xem và sửa nội dung, không lưu trữ hay xóa được.
function FixedPageActions({ page }: { page: AdminPage }) {
  const websiteUrl = useWebsiteUrl();
  return <span className="admin-content-actions">
    {page.status === "published" ? <Link aria-label={`Xem trang ${page.title}`} className="admin-content-actions__button admin-content-actions__view" href={websiteUrl(getPublicPath(page))} rel="noreferrer" target="_blank" title="Xem trang"><Eye aria-hidden="true" size={16} /></Link> : null}
    <Link aria-label={`Chỉnh sửa trang ${page.title}`} className="admin-content-actions__button admin-content-actions__edit" href={pageEditHref(page)} title="Chỉnh sửa trang"><Pencil aria-hidden="true" size={16} /></Link>
  </span>;
}

// Trang thuộc website nhánh: màn sửa mở với ?from=<mã nhánh> để thanh vị trí và nút đóng về nhánh đó.
const pageEditHref = (page: AdminPage) => { const branch = branchOfPageSlug(page.slug); return branch ? `/admin/pages/${page.id}?from=${branch.id}` : `/admin/pages/${page.id}`; };

type PagesManagerProps = {
  counts: Record<MainPageType, number>;
  /** 2 khi bảng nằm trong màn khác đã có tiêu đề (tab Trang website của website nhánh). */
  headingLevel?: 1 | 2;
  initialQuery: string;
  initialStatus: PageStatus | "all";
  initialType: StaticPageType;
  result: AdminListResult<AdminPage>;
};

/**
 * Màn "Trang website": mọi trang trừ Trang chủ (có mục riêng) trong một bảng — trang nội dung có sẵn (Giới thiệu, Liên hệ,
 * Chính sách…), trang danh sách (phần đầu và SEO của /news, /equipment…) và trang tự tạo; tab lọc theo loại.
 * Chọn nhiều dòng để xuất bản / chuyển về nháp / khôi phục; lưu trữ và xóa chỉ áp dụng cho trang tự tạo (trang có sẵn do code quản lý đường dẫn).
 */
export function PagesManager({ counts, headingLevel, initialQuery, initialStatus, initialType, result }: PagesManagerProps) {
  const { navigate, pagination, searchParams, setFilter, setSort, sort } = useListNavigation();
  const [query, setQuery] = useState(initialQuery);
  const branch = isBranchSiteId(initialType) ? branchSiteConfig(initialType) : undefined;
  const { selectedIds, setSelectedIds, clear } = useRowSelection(searchParams.toString());
  const chips: AdminFilterChip[] = [
    ...(initialQuery ? [{ key: "query", label: `Từ khóa: “${initialQuery}”`, onRemove: () => { setQuery(""); navigate({ page: undefined, query: undefined }); } }] : []),
    ...(initialStatus !== "all" ? [{ key: "status", label: `Trạng thái: ${statusLabels[initialStatus]}`, onRemove: () => setFilter("status", undefined) }] : []),
  ];
  const filtered = chips.length > 0;
  const columns = useMemo<AdminDataTableColumn<AdminPage>[]>(() => [
    { id: "page", label: "Trang", defaultWidth: 320, minWidth: 220, sortKey: "title", cell: (page) => <Link className="block hover:text-[var(--cms-primary)]" href={pageEditHref(page)}><strong className="block">{page.title}</strong><span className="admin-field__hint block">{getPublicPath(page)}</span></Link> },
    { id: "kind", label: "Loại", defaultWidth: 240, minWidth: 160, cell: (page) => <PageKind page={page} /> },
    { id: "status", label: "Trạng thái", defaultWidth: 140, minWidth: 120, sortKey: "status", cell: (page) => <StatusBadge status={page.status} /> },
    { id: "updatedAt", label: "Cập nhật", defaultWidth: 140, minWidth: 120, sortKey: "updatedAt", sortFirst: "desc", cell: (page) => <span className="admin-text-muted">{dateFormatter.format(new Date(page.updatedAt))}</span> },
    { id: "actions", label: "Thao tác", defaultWidth: 120, minWidth: 120, align: "right", cell: (page) => isCustomPage(page) || page.status === "archived"
      ? <AdminContentActions module="pages" deleteMutation={page.status === "archived" && isCustomPage(page) ? { method: "DELETE", url: `/api/v1/admin/pages/${page.id}`, body: { expectedVersion: page.draftVersion } } : undefined} editHref={pageEditHref(page)} isArchived={page.status === "archived"} label="trang" mutation={pageStateRequest(page, page.status === "archived" ? "restore" : "archive")} viewHref={page.status === "published" ? getPublicPath(page) : undefined} />
      : <FixedPageActions page={page} /> },
  ], []);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    navigate({ page: undefined, query: query.trim() || undefined });
  }

  const createButton = branch ? <AdminButton hideWithoutPermission href={branchNewPageHref(branch)} leadingIcon={<Plus aria-hidden="true" size={16} />} permission="pages.create">Tạo trang {branch.shortName}</AdminButton> : <AdminButton hideWithoutPermission href="/admin/pages/new" leadingIcon={<Plus aria-hidden="true" size={16} />} permission="pages.create">Tạo trang mới</AdminButton>;

  return <AdminListPage variant="dense">
    <AdminCard>
      <AdminListHeader actions={createButton} headingLevel={headingLevel} description={`${result.total} trang${filtered ? " khớp bộ lọc" : ""}`} title={branch ? `Trang website ${branch.shortName}` : "Trang nội dung"} />
      {/* Trang của nhánh chỉ xem ở danh sách riêng của website nhánh (mở từ nhánh), không lẫn vào danh sách của website chính. */}
      {branch ? null : <AdminFilterTabs<MainPageType> restoreNavigationFocus ariaLabel="Loại trang" items={typeTabs.map((tab) => ({ value: tab.value, label: `${tab.label} (${counts[tab.value]})` }))} onValueChange={(value) => { clear(); setFilter("type", value === "all" ? undefined : value); }} value={initialType as MainPageType} />}
      <AdminFilterBar onSubmit={submitSearch} chips={chips} onClearAll={() => { setQuery(""); navigate({ page: undefined, query: undefined, status: undefined }); }} search={<AdminSearchField label="Tìm trang" onChange={(event) => setQuery(event.target.value)} placeholder="Tìm theo tên hoặc đường dẫn" value={query} />}>
        <select aria-label="Lọc theo trạng thái" onChange={(event) => setFilter("status", event.target.value === "all" ? undefined : event.target.value)} value={initialStatus}>
          <option value="all">Tất cả trạng thái</option>
          {Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </AdminFilterBar>
      <ContentBulkBar archiveBlockedReason="Trang có sẵn của website không lưu trữ hay xóa được; chuyển về nháp nếu cần ẩn tạm." canArchive={isCustomPage} deleteRequest={(page) => ({ method: "DELETE", url: `/api/v1/admin/pages/${page.id}`, body: { expectedVersion: page.draftVersion } })} items={result.items} module="pages" noun="trang" onClear={clear} request={pageStateRequest} selectedIds={selectedIds} />
      <AdminDataTable columns={columns} emptyAction={!filtered && (initialType === "all" || initialType === "custom" || branch) ? createButton : undefined} emptyMessage={filtered ? "Không có trang khớp bộ lọc." : emptyMessage(initialType)} getRowId={(page) => page.id} getRowLabel={(page) => page.title} onSelectionChange={setSelectedIds} onSortChange={setSort} rows={result.items} selectedIds={selectedIds} sort={sort} tableId="static-pages" />
      <AdminPagination unit="trang" page={result.page} pageSize={result.pageSize} total={result.total} totalPages={result.totalPages} {...pagination} />
    </AdminCard>
  </AdminListPage>;
}

function StatusBadge({ status }: { status: PageStatus }) { const tones: Record<PageStatus, AdminFeedbackTone> = { draft: "neutral", review: "warning", scheduled: "info", published: "success", archived: "neutral" }; return <AdminStatusBadge tone={tones[status]}>{statusLabels[status]}</AdminStatusBadge>; }
