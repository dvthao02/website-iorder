"use client";

import { requestAdminJson } from "@/lib/admin-api";
import { branchSiteConfig, type BranchSiteId } from "@iorder/shared/server/shared/branch-site-paths";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { LoaderCircle, Pencil, Plus, Trash2 } from "lucide-react";

import type { AdminListPage as AdminListResult } from "@iorder/shared/server/shared/admin-list.contract";
import type { EquipmentGroup, EquipmentItem } from "@/components/admin/equipment-editor";
import { AdminButton } from "@/components/admin/ui/admin-button";
import { AdminCard } from "@/components/admin/ui/admin-card";
import { AdminContentActions } from "@/components/admin/ui/admin-content-actions";
import { useAdminConfirm } from "@/components/admin/ui/admin-confirm-dialog";
import { AdminDataTable, type AdminDataTableColumn } from "@/components/admin/ui/admin-data-table";
import { AdminStatusBadge, type AdminFeedbackTone, useAdminToast } from "@/components/admin/ui/admin-feedback";
import { AdminRouteTabs } from "@/components/admin/ui/admin-route-tabs";
import { AdminRowTitle } from "@/components/admin/ui/admin-row-title";
import { DataTransferActions } from "@/components/admin/data-transfer-actions";
import { AdminFilterBar, type AdminFilterChip } from "@/components/admin/ui/admin-filter-bar";
import { AdminListHeader } from "@/components/admin/ui/admin-list-header";
import { AdminListPage } from "@/components/admin/ui/admin-list-page";
import { AdminSearchField } from "@/components/admin/ui/admin-search-field";
import { AdminPagination } from "@/components/admin/ui/admin-pagination";
import { withSinglePendingAction } from "@/components/admin/ui/single-pending-action";
import { ContentBulkBar, useRowSelection } from "@/components/admin/ui/content-bulk-bar";
import { useListNavigation } from "@/components/admin/ui/use-list-navigation";
import { parseDeletedEntityId } from "@/lib/admin-detail-payload";
import { useAdminPermissions } from "./ui/admin-permissions";

const statusLabels: Record<EquipmentItem["status"], string> = { archived: "Lưu trữ", draft: "Bản nháp", published: "Đã xuất bản", review: "Chờ duyệt", scheduled: "Hẹn giờ" };
const priceFormatter = new Intl.NumberFormat("vi-VN");
const dateFormatter = new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeZone: "Asia/Ho_Chi_Minh" });
const statusTones: Record<EquipmentItem["status"], AdminFeedbackTone> = { archived: "neutral", draft: "neutral", published: "success", review: "warning", scheduled: "info" };

type EquipmentManagerListProps = {
  groups: EquipmentGroup[];
  initialGroupId: string;
  initialQuery: string;
  initialStatus: "all" | EquipmentItem["status"];
  initialTab: "items" | "groups";
  result: AdminListResult<EquipmentItem>;
  /** Mã website nhánh (vd. `ev`): danh sách sản phẩm của nhánh đó; tạo mới thì đường dẫn tự có tiền tố của nhánh (ev-). */
  site?: BranchSiteId;
};

// Sản phẩm của nhánh mở màn sửa với ?from=<mã nhánh> để thanh vị trí và nút đóng quay về nhánh đó.
const editHref = (id: string, site?: BranchSiteId) => site ? `/admin/equipment/${id}?from=${site}` : `/admin/equipment/${id}`;
const groupEditHref = (id: string, site?: BranchSiteId) => `/admin/equipment/groups?edit=${id}${site ? `&site=${site}` : ""}`;

type BranchConfig = ReturnType<typeof branchSiteConfig>;
type SetListFilter = ReturnType<typeof useListNavigation>["setFilter"];

// Thẻ bộ lọc đang áp dụng phía trên bảng; bấm × trên thẻ nào thì bỏ bộ lọc đó.
function equipmentChips({ clearQuery, groups, initialGroupId, initialQuery, initialStatus, setFilter }: Pick<EquipmentManagerListProps, "groups" | "initialGroupId" | "initialQuery" | "initialStatus"> & { clearQuery: () => void; setFilter: SetListFilter }): AdminFilterChip[] {
  return [
    ...(initialQuery ? [{ key: "query", label: `Từ khóa: “${initialQuery}”`, onRemove: clearQuery }] : []),
    ...(initialGroupId !== "all" ? [{ key: "groupId", label: `Nhóm: ${groups.find((group) => group.id === initialGroupId)?.name ?? "?"}`, onRemove: () => setFilter("groupId", undefined) }] : []),
    ...(initialStatus !== "all" ? [{ key: "status", label: `Trạng thái: ${statusLabels[initialStatus]}`, onRemove: () => setFilter("status", undefined) }] : []),
  ];
}

// Đổi tab bỏ toàn bộ bộ lọc/sắp xếp của tab kia.
// Danh sách sản phẩm của nhánh và danh sách của website chính là hai màn riêng: đổi tab vẫn giữ ?site=<mã nhánh>, không lẫn sang website kia.
function equipmentTabHref(site: BranchSiteId | undefined, tab?: string) {
  if (site) return `/admin/equipment?site=${site}${tab ? `&tab=${tab}` : ""}`;
  return `/admin/equipment${tab ? `?tab=${tab}` : ""}`;
}

function createHref(activeTab: EquipmentManagerListProps["initialTab"], site: BranchSiteId | undefined) {
  if (activeTab === "items") return site ? `/admin/equipment/new?site=${site}` : "/admin/equipment/new";
  return site ? `/admin/equipment/groups?create=1&site=${site}` : "/admin/equipment/groups?create=1";
}

function createLabel(activeTab: EquipmentManagerListProps["initialTab"], branch: BranchConfig | undefined) {
  if (activeTab === "items") return branch ? `Thêm sản phẩm ${branch.shortName}` : "Thêm thiết bị";
  return branch ? `Thêm danh mục ${branch.shortName}` : "Thêm nhóm thiết bị";
}

function listTitle(activeTab: EquipmentManagerListProps["initialTab"], branch: BranchConfig | undefined) {
  if (branch) return `Sản phẩm ${branch.shortName}`;
  return activeTab === "groups" ? "Nhóm thiết bị" : "Thiết bị";
}

const groupsLabel = (branch: BranchConfig | undefined) => branch ? `Danh mục ${branch.shortName}` : "Nhóm thiết bị";

// Phạm vi xuất khi đang lọc: đúng bộ lọc đang xem (bỏ các bộ lọc "Tất cả").
function filteredExport({ filtered, initialGroupId, initialQuery, initialStatus, total }: Pick<EquipmentManagerListProps, "initialGroupId" | "initialQuery" | "initialStatus"> & { filtered: boolean; total: number }) {
  if (!filtered) return null;
  return { count: total, filter: { query: initialQuery, status: initialStatus === "all" ? undefined : initialStatus, groupId: initialGroupId === "all" ? undefined : initialGroupId } };
}

export function EquipmentManagerList({ groups, initialGroupId, initialQuery, initialStatus, initialTab, result, site }: EquipmentManagerListProps) {
  const branch = site ? branchSiteConfig(site) : undefined;
  const activeTab = initialTab;
  const { navigate, pagination, searchParams, setFilter, setSort, sort } = useListNavigation();
  const [query, setQuery] = useState(initialQuery);
  const { selectedIds, setSelectedIds, clear } = useRowSelection(searchParams.toString());
  const clearQuery = () => { setQuery(""); navigate({ page: undefined, query: undefined }); };
  const chips = equipmentChips({ clearQuery, groups, initialGroupId, initialQuery, initialStatus, setFilter });
  const filtered = chips.length > 0;
  const columns = useMemo<AdminDataTableColumn<EquipmentItem>[]>(() => [
    // Tổng độ rộng mặc định ≤ ~1130px để bảng vừa khung ở màn 1440px mà không cuộn ngang.
    { id: "name", label: "Thiết bị", defaultWidth: 260, minWidth: 200, sortKey: "name", cell: (item) => <AdminRowTitle href={editHref(item.id, site)} imageUrl={item.coverUrl} title={item.name} /> },
    { id: "group", label: "Nhóm", defaultWidth: 160, minWidth: 140, sortKey: "group", cell: (item) => <span className="admin-text-muted">{item.groupName}</span> },
    { id: "model", label: "Model", defaultWidth: 130, minWidth: 110, cell: (item) => <span className="admin-text-muted">{item.modelCode ?? "—"}</span> },
    { id: "price", label: "Giá", defaultWidth: 130, minWidth: 110, align: "right", sortKey: "priceVnd", cell: (item) => <span className="admin-text-muted">{item.priceVnd ? `${priceFormatter.format(item.priceVnd)} ₫` : "Liên hệ"}</span> },
    { id: "status", label: "Trạng thái", defaultWidth: 150, minWidth: 130, sortKey: "status", cell: (item) => <AdminStatusBadge tone={statusTones[item.status]}>{statusLabels[item.status]}</AdminStatusBadge> },
    { id: "updatedAt", label: "Cập nhật", defaultWidth: 140, minWidth: 130, sortKey: "updatedAt", sortFirst: "desc", cell: (item) => <span className="admin-text-muted">{dateFormatter.format(new Date(item.updatedAt))}</span> },
    { id: "actions", label: "Thao tác", defaultWidth: 120, minWidth: 120, align: "right", cell: (item) => <AdminContentActions module="equipment" deleteMutation={item.status === "archived" ? { method: "DELETE", url: `/api/v1/admin/equipment/${item.id}?expectedVersion=${item.version}` } : undefined} editHref={editHref(item.id, site)} isArchived={item.status === "archived"} label="thiết bị" mutation={{ method: "PATCH", url: `/api/v1/admin/equipment/${item.id}`, body: { action: item.status === "archived" ? "restore" : "archive", expectedVersion: item.version } }} viewHref={item.status === "published" ? `/equipment/${item.slug}` : undefined} /> },
  ], [site]);
  const groupColumns = useMemo<AdminDataTableColumn<EquipmentGroup>[]>(() => [
    { id: "name", label: groupsLabel(branch), defaultWidth: 280, minWidth: 200, sortValue: (group) => group.name, cell: (group) => <Link href={groupEditHref(group.id, site)}>{group.name}</Link> },
    { id: "path", label: "Đường dẫn", defaultWidth: 220, minWidth: 160, cell: (group) => <code className="admin-text-muted">{group.slug}</code> },
    { id: "visibility", label: "Hiển thị", defaultWidth: 150, minWidth: 130, sortValue: (group) => (group.isEnabled ? 0 : 1), cell: (group) => <AdminStatusBadge tone={group.isEnabled ? "success" : "neutral"}>{group.isEnabled ? "Đang hiển thị" : "Đã ẩn"}</AdminStatusBadge> },
    { id: "sort", label: "Thứ tự", defaultWidth: 120, minWidth: 100, sortValue: (group) => group.sortOrder, cell: (group) => <span className="admin-text-muted">{group.sortOrder}</span> },
    { id: "actions", label: "Thao tác", defaultWidth: 130, minWidth: 120, align: "right", cell: (group) => <EquipmentGroupActions group={group} site={site} /> },
  ], [branch, site]);

  function submitSearch(event: FormEvent<HTMLFormElement>) { event.preventDefault(); navigate({ page: undefined, query: query.trim() || undefined }); }

  const createButton = <AdminButton hideWithoutPermission permission="equipment.create" href={createHref(activeTab, site)} leadingIcon={<Plus aria-hidden="true" size={16} />}>{createLabel(activeTab, branch)}</AdminButton>;

  return <AdminListPage variant="dense">
    <AdminCard><AdminListHeader actions={<>{activeTab === "items" ? <DataTransferActions dataset="equipment" key="equipment" label="Thiết bị" module="equipment" scope={{ selectedIds, total: result.total, base: { site: site ?? "main" }, filtered: filteredExport({ filtered, initialGroupId, initialQuery, initialStatus, total: result.total }) }} /> : <DataTransferActions dataset="equipment-groups" key="equipment-groups" label="Nhóm thiết bị" module="equipment" />}{createButton}</>} description={`${result.total} thiết bị${filtered ? " khớp bộ lọc" : ""} · ${groups.length} nhóm`} title={listTitle(activeTab, branch)} />
      {site ? <AdminRouteTabs ariaLabel="Loại nội dung thiết bị" items={[{ label: `Thiết bị (${result.total})`, value: "items", href: equipmentTabHref(site) }, { label: `${groupsLabel(branch)} (${groups.length})`, value: "groups", href: equipmentTabHref(site, "groups") }]} value={activeTab} /> : null}
      {activeTab === "items" ? <><AdminFilterBar onSubmit={submitSearch} chips={chips} onClearAll={() => { setQuery(""); navigate({ page: undefined, query: undefined, status: undefined, groupId: undefined }); }} search={<AdminSearchField id="equipment-search" label="Tìm kiếm thiết bị" onChange={(event) => setQuery(event.target.value)} placeholder="Tìm tên, đường dẫn hoặc model" value={query} />}><select aria-label="Lọc theo nhóm" onChange={(event) => setFilter("groupId", event.target.value === "all" ? undefined : event.target.value)} value={initialGroupId}><option value="all">Tất cả nhóm</option>{groups.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}</select><select aria-label="Lọc theo trạng thái" onChange={(event) => setFilter("status", event.target.value === "all" ? undefined : event.target.value)} value={initialStatus}><option value="all">Tất cả trạng thái</option>{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></AdminFilterBar><ContentBulkBar items={result.items} module="equipment" noun="thiết bị" onClear={clear} request={(item, action) => ({ method: "PATCH", url: `/api/v1/admin/equipment/${item.id}`, body: { action, expectedVersion: item.version } })} deleteRequest={(item) => ({ method: "DELETE", url: `/api/v1/admin/equipment/${item.id}?expectedVersion=${item.version}` })} selectedIds={selectedIds} /><AdminDataTable columns={columns} emptyAction={filtered ? undefined : createButton} emptyMessage={filtered ? "Không có thiết bị khớp bộ lọc." : "Chưa có thiết bị nào."} getRowId={(item) => item.id} getRowLabel={(item) => item.name} onSelectionChange={setSelectedIds} onSortChange={setSort} rows={result.items} selectedIds={selectedIds} sort={sort} tableId="equipment" /><AdminPagination unit="thiết bị" page={result.page} pageSize={result.pageSize} total={result.total} totalPages={result.totalPages} {...pagination} /></> : <AdminDataTable columns={groupColumns} emptyAction={createButton} emptyMessage="Chưa có nhóm thiết bị nào. Hãy tạo nhóm trước khi thêm thiết bị." getRowId={(group) => group.id} getRowLabel={(group) => group.name} rows={groups} tableId="equipment-groups" />}
    </AdminCard>
  </AdminListPage>;
}


function EquipmentGroupActions({ group, site }: { group: EquipmentGroup; site?: BranchSiteId }) {
  const { can } = useAdminPermissions();
  const router = useRouter();
  const { confirm } = useAdminConfirm();
  const { show } = useAdminToast();
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);

  async function remove() {
    if (pending.current) return;
    if (!await confirm({ title: "Xác nhận xóa nhóm thiết bị", message: `Xóa nhóm “${group.name}” khỏi CMS? Chỉ nhóm không còn thiết bị mới có thể xóa.`, confirmLabel: "Xóa", tone: "danger" })) return;
    return withSinglePendingAction(pending, async () => {
    setBusy(true);
    try {
      const requestUrl = `/api/v1/admin/equipment/${group.id}?kind=groups`;
      const payload = await requestAdminJson(requestUrl, "DELETE", undefined, "Không thể xóa nhóm thiết bị.");
      parseDeletedEntityId(payload, requestUrl);
      show("Đã xóa nhóm thiết bị khỏi CMS.", "success");
      router.refresh();
    } catch (error) {
      show(error instanceof Error ? error.message : "Không kết nối được máy chủ.", "error");
    } finally {
      setBusy(false);
    }
    });
  }

  return <span className="admin-content-actions">
    <Link aria-label={`Chỉnh sửa nhóm ${group.name}`} className="admin-content-actions__button admin-content-actions__edit" href={groupEditHref(group.id, site)} title={`Chỉnh sửa nhóm ${group.name}`}><Pencil aria-hidden="true" size={16} /></Link>
    {can("equipment.delete") ? <button aria-busy={busy} aria-label={`Xóa nhóm ${group.name}`} className="admin-content-actions__button admin-content-actions__delete" disabled={busy} onClick={() => void remove()} title={`Xóa nhóm ${group.name}`} type="button">{busy ? <LoaderCircle aria-hidden="true" className="admin-content-actions__spinner" size={16} /> : <Trash2 aria-hidden="true" size={16} />}</button> : null}
  </span>;
}
